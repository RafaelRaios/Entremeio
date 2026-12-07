-- =====================================================================
-- Confirmação do cadastro pelo paciente
--
-- O cadastro feito pela psicóloga só fica concluído quando o paciente
-- confirma os dados e aceita o termo. Até lá o vínculo fica 'convidado'
-- (status que já existia no esquema). Enquanto não confirmado:
--   - o paciente vê quem o cadastrou e com quais dados, e pode confirmar
--     ou dizer "não reconheço este cadastro";
--   - a psicóloga pode cancelar o cadastro e refazê-lo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Paciente: cadastros que esperam a confirmação dele
-- security definer porque, com o vínculo 'convidado', o RLS ainda não
-- deixa o paciente ver o nome da psicóloga.
-- ---------------------------------------------------------------------
create function meus_cadastros_pendentes()
returns table (
    paciente_id  bigint,
    psicologa    text,
    nome         text,
    cpf          text,
    telefone     text,
    email        text
)
language sql stable security definer set search_path = public as $$
    select p.id, ps.nome, p.nome, p.cpf, p.telefone, p.email
      from paciente p
      join vinculo v   on v.paciente_id = p.id and v.status = 'convidado'
      join psicologa ps on ps.id = v.psicologa_id
     where p.usuario_id = auth.uid()
     order by p.id;
$$;

revoke execute on function meus_cadastros_pendentes() from public, anon;
grant execute on function meus_cadastros_pendentes() to authenticated;

-- ---------------------------------------------------------------------
-- 2. Paciente confirma: aceita o termo e ativa os vínculos pendentes.
-- (Mesmo nome de antes, para o app não mudar a chamada.)
-- ---------------------------------------------------------------------
create or replace function registrar_consentimento() returns void
language plpgsql volatile security definer set search_path = public as $$
begin
    update paciente
       set consentimento_em = now()
     where usuario_id = auth.uid()
       and consentimento_em is null;

    update vinculo v
       set status = 'ativo'
      from paciente p
     where p.id = v.paciente_id
       and p.usuario_id = auth.uid()
       and v.status = 'convidado';
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Paciente não reconhece o cadastro: o vínculo pendente é encerrado e
-- a conta dele deixa de ficar ligada a esse cadastro. A psicóloga vê o
-- cadastro como "Recusado" e pode excluí-lo.
-- ---------------------------------------------------------------------
create function recusar_cadastro() returns void
language plpgsql volatile security definer set search_path = public as $$
declare
    pendentes bigint[];
begin
    select array_agg(p.id) into pendentes
      from paciente p
      join vinculo v on v.paciente_id = p.id and v.status = 'convidado'
     where p.usuario_id = auth.uid()
       and p.consentimento_em is null;

    if pendentes is null then
        return;
    end if;

    update vinculo
       set status = 'encerrado', data_fim = current_date
     where paciente_id = any (pendentes)
       and status = 'convidado';

    update paciente set usuario_id = null where id = any (pendentes);
end;
$$;

revoke execute on function recusar_cadastro() from public, anon;
grant execute on function recusar_cadastro() to authenticated;

-- ---------------------------------------------------------------------
-- 4. Psicóloga cancela um cadastro que o paciente ainda não confirmou
-- (dados errados, link perdido, paciente recusou). Apaga o cadastro, o
-- vínculo e o que ela já tiver preparado nele. Cadastro confirmado não é
-- apagado por aqui.
-- ---------------------------------------------------------------------
create function cancelar_cadastro(p_paciente bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
    vinculos bigint[];
begin
    if not exists (
        select 1 from paciente p
         where p.id = p_paciente
           and p.criado_por = auth.uid()
           and p.consentimento_em is null
    ) or exists (
        select 1 from vinculo v
         where v.paciente_id = p_paciente
           and (v.psicologa_id <> auth.uid() or v.status not in ('convidado', 'encerrado'))
    ) then
        raise exception 'Cadastro não encontrado ou já confirmado pelo paciente.'
            using errcode = 'P0002';
    end if;

    select array_agg(id) into vinculos from vinculo where paciente_id = p_paciente;

    -- lembrete e envio_notificacao saem em cascata com a atividade
    delete from entrega  where atividade_id in (select id from atividade where vinculo_id = any (vinculos));
    delete from atividade where vinculo_id = any (vinculos);
    delete from vinculo   where id = any (vinculos);
    delete from paciente  where id = p_paciente;
end;
$$;

revoke execute on function cancelar_cadastro(bigint) from public, anon;
grant execute on function cancelar_cadastro(bigint) to authenticated;
