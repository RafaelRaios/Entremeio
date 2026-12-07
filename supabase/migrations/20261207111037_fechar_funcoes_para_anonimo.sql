-- =====================================================================
-- Fecha as funções security definer para quem não está logado.
--
-- O Postgres dá EXECUTE a PUBLIC (todo mundo) em toda função nova. As
-- migrações anteriores revogaram só de "anon", então quem não estava logado
-- ainda conseguia chamá-las via PUBLIC. Achado pelos testes em testes/banco.
-- "authenticated" continua com acesso (as policies de RLS usam essas funções).
-- =====================================================================

revoke execute on function meu_perfil()                     from public, anon;
revoke execute on function eh_psicologa_do_vinculo(bigint)  from public, anon;
revoke execute on function eh_paciente_do_vinculo(bigint)   from public, anon;
revoke execute on function vinculo_da_atividade(bigint)     from public, anon;
revoke execute on function eh_paciente_da_psicologa(uuid)   from public, anon;
revoke execute on function eh_psicologa_do_paciente(bigint) from public, anon;

grant execute on function meu_perfil()                     to authenticated;
grant execute on function eh_psicologa_do_vinculo(bigint)  to authenticated;
grant execute on function eh_paciente_do_vinculo(bigint)   to authenticated;
grant execute on function vinculo_da_atividade(bigint)     to authenticated;
grant execute on function eh_paciente_da_psicologa(uuid)   to authenticated;
grant execute on function eh_psicologa_do_paciente(bigint) to authenticated;
