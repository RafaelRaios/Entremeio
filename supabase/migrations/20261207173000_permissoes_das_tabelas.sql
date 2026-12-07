-- Permissões de tabela para as roles da API.
--
-- O nosso projeto Supabase foi criado com o padrão novo: tabelas criadas em
-- public NÃO dão leitura nem escrita a anon, authenticated e service_role.
-- Sem estes GRANTs, nada passava pelo PostgREST: a psicóloga não conseguia
-- nem ler a própria linha em psicologa (erro 403 ao cadastrar paciente).
--
-- Regra daqui em diante: toda tabela nova precisa de GRANT explícito, além do
-- RLS com policies. O GRANT diz "pode tentar"; o RLS diz quais linhas.

-- service_role (Edge Functions e cron): acesso total, ignora o RLS.
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- authenticated (psicóloga e paciente logadas): o RLS decide as linhas.
grant select, insert, update, delete on
    psicologa, vinculo, disponibilidade, bloqueio, sessao, evolucao,
    modelo_atividade, atividade, anexo, lembrete, inscricao_push, envio_notificacao
  to authenticated;

-- paciente e entrega: insert/update só nas colunas liberadas pelas migrações
-- 20261207103800 e 20261207134248; aqui entram só leitura e exclusão.
grant select, delete on paciente, entrega to authenticated;

grant usage, select on all sequences in schema public to authenticated;

-- anon (sem login): nenhuma tabela.
