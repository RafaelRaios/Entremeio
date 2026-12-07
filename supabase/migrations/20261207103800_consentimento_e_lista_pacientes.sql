-- =====================================================================
-- Consentimento da paciente (LGPD) + lista de pacientes da psicóloga
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Consentimento
-- ---------------------------------------------------------------------
alter table paciente add column consentimento_em timestamptz;

-- O cliente só escreve as colunas "de cadastro" de paciente. Assim a psicóloga
-- não consegue marcar o consentimento pela paciente nem trocar usuario_id/criado_por
-- (essas colunas só mudam por função security definer ou pelo servidor).
revoke insert, update on paciente from anon, authenticated;
grant insert (criado_por, nome, email, cpf, telefone, data_nascimento, fuso_horario)
    on paciente to authenticated;
grant update (nome, email, cpf, telefone, data_nascimento, fuso_horario)
    on paciente to authenticated;

-- A paciente logada aceita o termo. Vale para todos os cadastros dela
-- (uma linha por psicóloga). Só grava a primeira data de aceite.
create function registrar_consentimento() returns void
language sql volatile security definer set search_path = public as $$
    update paciente
       set consentimento_em = now()
     where usuario_id = auth.uid()
       and consentimento_em is null;
$$;

revoke execute on function registrar_consentimento() from public, anon;
grant execute on function registrar_consentimento() to authenticated;

-- meu_perfil() passa a dizer se a paciente já aceitou o termo.
create or replace function meu_perfil() returns jsonb
language sql stable security definer set search_path = public as $$
    select coalesce(
        (select jsonb_build_object('tipo', 'psicologa', 'nome', nome)
           from psicologa where id = auth.uid()),
        (select jsonb_build_object(
                    'tipo', 'paciente',
                    'nome', min(nome),
                    'consentiu', bool_and(consentimento_em is not null))
           from paciente where usuario_id = auth.uid()
          having count(*) > 0),
        jsonb_build_object('tipo', 'desconhecido')
    );
$$;

-- ---------------------------------------------------------------------
-- 2. Lista de pacientes da psicóloga logada
-- security definer porque precisa olhar auth.users (se a paciente já criou
-- a senha); o filtro por auth.uid() garante que cada uma vê só as suas.
-- ---------------------------------------------------------------------
create function meus_pacientes()
returns table (
    paciente_id     bigint,
    nome            text,
    email           text,
    telefone        text,
    cpf             text,
    criado_em       timestamptz,
    vinculo_id      bigint,
    status_vinculo  text,
    acesso_ativo    boolean,
    consentiu       boolean,
    ultimo_diario   timestamptz
)
language sql stable security definer set search_path = public as $$
    select p.id,
           p.nome,
           p.email,
           p.telefone,
           p.cpf,
           p.criado_em,
           v.id,
           v.status,
           exists (
               select 1 from auth.users u
                where u.id = p.usuario_id
                  and coalesce(u.encrypted_password, '') <> ''
           ),
           p.consentimento_em is not null,
           (select max(e.enviado_em)
              from entrega e
              join atividade a on a.id = e.atividade_id
             where a.vinculo_id = v.id
               and a.modelo_id = 1)
      from vinculo v
      join paciente p on p.id = v.paciente_id
     where v.psicologa_id = auth.uid()
     order by p.nome;
$$;

revoke execute on function meus_pacientes() from public, anon;
grant execute on function meus_pacientes() to authenticated;
