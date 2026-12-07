-- =====================================================================
-- Psicóloga gerencia os próprios pacientes
--
-- O paciente é uma entidade fraca da psicóloga: cada psicóloga tem a sua
-- linha em `paciente` (e o seu `vinculo`), mesmo quando a mesma pessoa (a
-- mesma conta) é paciente de outras. Tudo aqui age só sobre a linha e o
-- vínculo da psicóloga logada: nunca sobre a conta do paciente nem sobre
-- os cadastros dele com outras psicólogas.
--
-- Situações do vínculo:
--   convidado -> ativo      (o paciente confirma; ver 20261207190000)
--   ativo    <-> pausado    (pausado: sem lembretes; o paciente ainda responde)
--   ativo/pausado -> encerrado (fim do acompanhamento; o paciente deixa de ver)
--   encerrado -> ativo      (retomar, se o paciente já tinha confirmado)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. O paciente só vê (e responde) vínculos em andamento.
-- Antes valia qualquer situação: pendente e encerrado também.
-- ---------------------------------------------------------------------
create or replace function eh_paciente_do_vinculo(v bigint) returns boolean
language sql stable security definer set search_path = public as $$
    select exists (
        select 1 from vinculo vi join paciente p on p.id = vi.paciente_id
        where vi.id = v and p.usuario_id = auth.uid()
          and vi.status in ('ativo', 'pausado')
    );
$$;

-- ---------------------------------------------------------------------
-- 2. Lembretes só para vínculo ativo (não para pendente, pausado ou encerrado).
-- ---------------------------------------------------------------------
create or replace function lembretes_devidos(p_agora timestamptz default now())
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
           and v.status = 'ativo'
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

-- ---------------------------------------------------------------------
-- 3. Edição do cadastro: e-mail e CPF não mudam depois de criados.
-- O e-mail é o que liga o cadastro à conta do paciente; trocá-lo aqui
-- deixaria cadastro e conta desencontrados. Para corrigir um cadastro
-- ainda não confirmado: excluir e cadastrar de novo.
-- ---------------------------------------------------------------------
revoke update (email, cpf) on paciente from authenticated;

-- ---------------------------------------------------------------------
-- 4. Mudar a situação do acompanhamento.
-- ---------------------------------------------------------------------
create function alterar_situacao(p_paciente bigint, p_status text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
    v        vinculo%rowtype;
    confirmou boolean;
begin
    select * into v from vinculo
     where paciente_id = p_paciente and psicologa_id = auth.uid()
     order by id desc limit 1;
    if not found then
        raise exception 'Paciente não encontrado.' using errcode = 'P0002';
    end if;
    select consentimento_em is not null into confirmou from paciente where id = p_paciente;

    if not (
           (p_status = 'pausado'   and v.status = 'ativo')
        or (p_status = 'ativo'     and v.status = 'pausado')
        or (p_status = 'ativo'     and v.status = 'encerrado' and confirmou)
        or (p_status = 'encerrado' and v.status in ('ativo', 'pausado'))
    ) then
        raise exception 'Não é possível mudar de % para %.', v.status, p_status using errcode = '22023';
    end if;

    update vinculo
       set status   = p_status,
           data_fim = case when p_status = 'encerrado' then current_date end
     where id = v.id;
end;
$$;

revoke execute on function alterar_situacao(bigint, text) from public, anon;
grant execute on function alterar_situacao(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Excluir o cadastro e os dados clínicos dele COM ESTA psicóloga.
-- Permitido para cadastro não confirmado (pendente ou recusado) ou com o
-- acompanhamento encerrado (ex.: o paciente pediu a exclusão, LGPD).
-- A conta do paciente e os cadastros com outras psicólogas ficam.
-- Substitui cancelar_cadastro().
-- ---------------------------------------------------------------------
create function excluir_paciente(p_paciente bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
    vinculos bigint[];
begin
    if not exists (select 1 from paciente where id = p_paciente and criado_por = auth.uid())
       or exists (select 1 from vinculo where paciente_id = p_paciente and psicologa_id <> auth.uid())
    then
        raise exception 'Paciente não encontrado.' using errcode = 'P0002';
    end if;

    if exists (
        select 1 from vinculo v join paciente p on p.id = v.paciente_id
         where v.paciente_id = p_paciente
           and p.consentimento_em is not null
           and v.status <> 'encerrado'
    ) then
        raise exception 'Encerre o acompanhamento antes de excluir os dados.' using errcode = '22023';
    end if;

    select array_agg(id) into vinculos from vinculo where paciente_id = p_paciente;

    -- anexo sai em cascata com a entrega; lembrete e envio_notificacao com a atividade
    delete from entrega  where atividade_id in (select id from atividade where vinculo_id = any (vinculos));
    delete from atividade where vinculo_id = any (vinculos);
    delete from evolucao  where sessao_id in (select id from sessao where vinculo_id = any (vinculos));
    delete from sessao    where vinculo_id = any (vinculos);
    delete from vinculo   where id = any (vinculos);
    delete from paciente  where id = p_paciente;
end;
$$;

revoke execute on function excluir_paciente(bigint) from public, anon;
grant execute on function excluir_paciente(bigint) to authenticated;

drop function cancelar_cadastro(bigint);
