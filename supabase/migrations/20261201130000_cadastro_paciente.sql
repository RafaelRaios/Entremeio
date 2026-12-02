-- =====================================================================
-- Cadastro de pacientes pela psicóloga + dois tipos de login
-- =====================================================================

-- ---------------------------------------------------------------------
-- CPF (necessário para o recibo do Receita Saúde)
-- ---------------------------------------------------------------------
create function cpf_valido(c text) returns boolean
language plpgsql immutable as $$
declare
    soma int; resto int; i int;
begin
    if c is null or c !~ '^\d{11}$' or c ~ '^(\d)\1{10}$' then
        return false;
    end if;
    for d in 1..2 loop
        soma := 0;
        for i in 1..(8 + d) loop
            soma := soma + substr(c, i, 1)::int * (10 + d - i);
        end loop;
        resto := (soma * 10) % 11;
        if resto = 10 then resto := 0; end if;
        if resto <> substr(c, 9 + d, 1)::int then
            return false;
        end if;
    end loop;
    return true;
end;
$$;

alter table paciente  add column cpf text check (cpf is null or cpf_valido(cpf));
alter table psicologa add column cpf text check (cpf is null or cpf_valido(cpf));

-- Unicidade POR PSICÓLOGA, não global: se fosse global, uma psicóloga
-- descobriria que a pessoa já é paciente de outra ao tentar cadastrar.
alter table paciente drop constraint paciente_email_key;
alter table paciente drop constraint paciente_usuario_id_key;
create unique index paciente_email_por_psicologa on paciente (criado_por, lower(email));
create unique index paciente_cpf_por_psicologa   on paciente (criado_por, cpf);
create index on paciente (usuario_id);
create index on paciente (lower(email));

-- ---------------------------------------------------------------------
-- Perfil de psicóloga só é criado pelo administrador (painel/SQL),
-- para um paciente não conseguir "virar" psicóloga.
-- ---------------------------------------------------------------------
drop policy psicologa_propria on psicologa;
create policy psicologa_le_propria on psicologa for select to authenticated
    using (id = auth.uid());
create policy psicologa_edita_propria on psicologa for update to authenticated
    using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------
-- O site pergunta "quem sou eu?" logo após o login
-- ---------------------------------------------------------------------
create function meu_perfil() returns jsonb
language sql stable security definer set search_path = public as $$
    select coalesce(
        (select jsonb_build_object('tipo', 'psicologa', 'nome', nome)
           from psicologa where id = auth.uid()),
        (select jsonb_build_object('tipo', 'paciente', 'nome', min(nome))
           from paciente where usuario_id = auth.uid()
          having count(*) > 0),
        jsonb_build_object('tipo', 'desconhecido')
    );
$$;

revoke execute on function meu_perfil() from anon;
grant execute on function meu_perfil() to authenticated;
