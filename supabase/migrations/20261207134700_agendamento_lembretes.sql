-- =====================================================================
-- Agendamento: a cada 5 minutos o banco chama a Edge Function enviar-lembretes.
--
-- A URL da função e o CRON_SECRET ficam no Supabase Vault (nada fixo aqui).
-- Antes de funcionar, alguém precisa gravá-los UMA VEZ no SQL Editor
-- (veja o README, seção "Lembretes por push"):
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1/enviar-lembretes', 'url_enviar_lembretes');
--   select vault.create_secret('<o mesmo CRON_SECRET da function>', 'cron_secret');
--
-- Esta migração depende de extensões que só existem no Supabase; o banco dos
-- testes automatizados (testes/) não a aplica.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Se já existir (ex.: migração reaplicada num projeto novo), recria.
select cron.unschedule(jobid) from cron.job where jobname = 'enviar-lembretes';

select cron.schedule(
    'enviar-lembretes',
    '*/5 * * * *',
    $$
    select net.http_post(
        url     := (select decrypted_secret from vault.decrypted_secrets where name = 'url_enviar_lembretes'),
        headers := jsonb_build_object(
                       'Content-Type', 'application/json',
                       'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets
                                                       where name = 'cron_secret')),
        body    := '{}'::jsonb,
        timeout_milliseconds := 30000
    )
    where exists (select 1 from vault.decrypted_secrets where name = 'url_enviar_lembretes');
    $$
);
