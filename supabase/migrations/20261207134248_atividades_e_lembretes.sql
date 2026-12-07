-- =====================================================================
-- Atividades que a psicóloga passa, respostas da paciente e lembretes
--
--   tipo 'lembrete'     -> a paciente marca se fez (respostas = {"feito": true|false})
--   tipo 'texto'        -> a paciente escreve uma resposta (entrega.texto)
--   tipo 'diario_sono'  -> modelo de sistema id=1 (formulário em modelo_atividade.campos)
--
-- Qualquer atividade pode ter um link (vídeo, texto, áudio) e lembretes por push
-- nos horários que a psicóloga escolhe (tabela lembrete, já existente).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Atividade: tipo e link
-- ---------------------------------------------------------------------
alter table atividade
    add column tipo text not null default 'texto'
        check (tipo in ('lembrete', 'texto', 'diario_sono')),
    add column link text
        check (link is null or link ~* '^https?://[^\s]+$'),
    add constraint atividade_titulo_preenchido check (length(btrim(titulo)) between 1 and 120);

update atividade set tipo = 'diario_sono' where modelo_id = 1;

-- ---------------------------------------------------------------------
-- 2. Lembrete: validações
-- ---------------------------------------------------------------------
alter table lembrete
    add constraint lembrete_mensagem_preenchida check (length(btrim(mensagem)) between 1 and 120),
    add constraint lembrete_dias_validos
        check (cardinality(dias_semana) > 0 and dias_semana <@ '{0,1,2,3,4,5,6}'::smallint[]);

-- ---------------------------------------------------------------------
-- 3. Entrega: um registro por dia (no fuso da paciente) e regras por tipo
-- ---------------------------------------------------------------------
alter table entrega add column referente_a date;
update entrega e
   set referente_a = (e.enviado_em at time zone p.fuso_horario)::date
  from atividade a
  join vinculo v on v.id = a.vinculo_id
  join paciente p on p.id = v.paciente_id
 where a.id = e.atividade_id;
alter table entrega alter column referente_a set not null;
create unique index entrega_uma_por_dia on entrega (atividade_id, referente_a);

create function preparar_entrega() returns trigger
language plpgsql security definer set search_path = public as $$
declare
    a record;
begin
    select at.tipo, at.recorrencia, at.status, p.fuso_horario
      into a
      from atividade at
      join vinculo v on v.id = at.vinculo_id
      join paciente p on p.id = v.paciente_id
     where at.id = new.atividade_id;

    if not found then
        raise exception 'Atividade não encontrada.' using errcode = 'P0002';
    end if;
    if a.status = 'cancelada' then
        raise exception 'Esta atividade foi encerrada pela psicóloga.' using errcode = 'P0001';
    end if;

    -- Pedido vindo do app (com usuário logado): a data é sempre a do servidor,
    -- para ninguém registrar em outro dia. Inserções administrativas mantêm a data.
    if auth.uid() is not null then
        new.enviado_em := now();
    end if;
    new.referente_a := (new.enviado_em at time zone a.fuso_horario)::date;

    if a.tipo = 'lembrete' and jsonb_typeof(new.respostas -> 'feito') is distinct from 'boolean' then
        raise exception 'Informe se fez ou não.' using errcode = '23514';
    end if;
    if a.tipo = 'texto' and coalesce(btrim(new.texto), '') = '' then
        raise exception 'Escreva sua resposta antes de enviar.' using errcode = '23514';
    end if;

    if a.recorrencia = 'unica' then
        if exists (select 1 from entrega where atividade_id = new.atividade_id) then
            raise exception 'Esta atividade já foi respondida.' using errcode = '23505';
        end if;
        update atividade set status = 'entregue' where id = new.atividade_id;
    end if;

    return new;
end;
$$;

create trigger ao_inserir_entrega
    before insert on entrega
    for each row execute function preparar_entrega();

-- Colunas que cada um pode escrever pelo app:
--   paciente envia só o conteúdo; psicóloga só marca como lida e comenta.
revoke insert, update on entrega from anon, authenticated;
grant insert (atividade_id, texto, respostas) on entrega to authenticated;
grant update (lida_em, comentario_psicologa)  on entrega to authenticated;

-- ---------------------------------------------------------------------
-- 4. Criar atividade + lembretes de uma vez (tudo ou nada)
-- security invoker: o RLS de atividade e lembrete continua valendo.
-- p_lembretes: [{"hora": "21:00", "mensagem": "...", "dias_semana": [0,1,...]}]
-- ---------------------------------------------------------------------
create function criar_atividade(
    p_vinculo     bigint,
    p_tipo        text,
    p_titulo      text,
    p_instrucoes  text  default null,
    p_link        text  default null,
    p_recorrencia text  default 'diaria',
    p_lembretes   jsonb default '[]'::jsonb
) returns bigint
language plpgsql security invoker set search_path = public as $$
declare
    v_id bigint;
    l    jsonb;
begin
    if not eh_psicologa_do_vinculo(p_vinculo) then
        raise exception 'Paciente não encontrado.' using errcode = '42501';
    end if;
    if p_recorrencia not in ('unica', 'diaria') then
        raise exception 'Repetição inválida.' using errcode = '22023';
    end if;

    insert into atividade (vinculo_id, tipo, titulo, instrucoes, link, recorrencia, modelo_id)
    values (p_vinculo, p_tipo, btrim(p_titulo), nullif(btrim(p_instrucoes), ''),
            nullif(btrim(p_link), ''), p_recorrencia,
            case when p_tipo = 'diario_sono' then 1 end)
    returning id into v_id;

    for l in select * from jsonb_array_elements(coalesce(p_lembretes, '[]'::jsonb)) loop
        insert into lembrete (atividade_id, mensagem, hora, dias_semana)
        values (
            v_id,
            btrim(l ->> 'mensagem'),
            (l ->> 'hora')::time,
            coalesce(
                (select array_agg(d::smallint order by d::smallint)
                   from jsonb_array_elements_text(l -> 'dias_semana') d),
                '{0,1,2,3,4,5,6}'::smallint[])
        );
    end loop;

    return v_id;
end;
$$;

revoke execute on function criar_atividade(bigint, text, text, text, text, text, jsonb) from public, anon;
grant execute on function criar_atividade(bigint, text, text, text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5. A psicóloga vê se a paciente já ativou as notificações (só sim/não)
-- ---------------------------------------------------------------------
create function paciente_tem_push(p_paciente bigint) returns boolean
language sql stable security definer set search_path = public as $$
    select exists (
        select 1
          from paciente p
          join inscricao_push i on i.usuario_id = p.usuario_id
         where p.id = p_paciente
           and eh_psicologa_do_paciente(p.id)
    );
$$;

revoke execute on function paciente_tem_push(bigint) from public, anon;
grant execute on function paciente_tem_push(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Medir abertura: o app chama ao abrir por uma notificação (?envio=ID)
-- ---------------------------------------------------------------------
create function marcar_notificacao_aberta(p_envio bigint) returns void
language sql volatile security definer set search_path = public as $$
    update envio_notificacao en
       set aberto_em = now()
      from lembrete l
      join atividade a on a.id = l.atividade_id
      join vinculo v on v.id = a.vinculo_id
      join paciente p on p.id = v.paciente_id
     where en.id = p_envio
       and en.lembrete_id = l.id
       and en.aberto_em is null
       and p.usuario_id = auth.uid();
$$;

revoke execute on function marcar_notificacao_aberta(bigint) from public, anon;
grant execute on function marcar_notificacao_aberta(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Quais lembretes enviar agora (usada pela Edge Function enviar-lembretes)
--
-- Devido = ativo, no dia da semana certo, horário já passou há menos de
-- 10 minutos (no fuso da paciente), ainda não enviado hoje, atividade não
-- encerrada e ainda não respondida hoje (não lembra de algo já feito).
-- ---------------------------------------------------------------------
create function lembretes_devidos(p_agora timestamptz default now())
returns table (lembrete_id bigint, atividade_id bigint, usuario_id uuid, mensagem text)
language sql stable security definer set search_path = public as $$
    with base as (
        select l.id   as lembrete_id,
               a.id   as atividade_id,
               p.usuario_id,
               l.mensagem,
               l.hora,
               l.dias_semana,
               l.ultimo_envio,
               p.fuso_horario,
               (p_agora at time zone p.fuso_horario) as agora_local
          from lembrete l
          join atividade a on a.id = l.atividade_id
          join vinculo v   on v.id = a.vinculo_id
          join paciente p  on p.id = v.paciente_id
         where l.ativo
           and a.status not in ('cancelada', 'entregue')
           and v.status in ('ativo', 'convidado')
           and p.usuario_id is not null
    )
    select b.lembrete_id, b.atividade_id, b.usuario_id, b.mensagem
      from base b
     where extract(dow from b.agora_local)::smallint = any (b.dias_semana)
       and b.agora_local >= b.agora_local::date + b.hora
       and b.agora_local <  b.agora_local::date + b.hora + interval '10 minutes'
       and (b.ultimo_envio is null
            or (b.ultimo_envio at time zone b.fuso_horario)::date < b.agora_local::date)
       and not exists (
            select 1 from entrega e
             where e.atividade_id = b.atividade_id
               and e.referente_a = b.agora_local::date);
$$;

revoke execute on function lembretes_devidos(timestamptz) from public, anon, authenticated;
grant execute on function lembretes_devidos(timestamptz) to service_role;
