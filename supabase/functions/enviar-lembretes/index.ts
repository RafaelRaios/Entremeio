// Edge Function: enviar-lembretes. A lógica está em handler.ts.
// Segredos (supabase secrets): CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// verify_jwt = false (em supabase/config.jsonc): quem chama é o pg_cron, com o CRON_SECRET.

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { criarHandler, type EnviarPush } from "./handler.ts";

webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT")!,
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

const enviarPush: EnviarPush = async (inscricao, payload) => {
  try {
    await webpush.sendNotification(
      { endpoint: inscricao.endpoint, keys: { p256dh: inscricao.p256dh, auth: inscricao.auth } },
      payload,
      { TTL: 60 * 60, urgency: "high" },
    );
    return "ok";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? "expirada" : "falha";
  }
};

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

Deno.serve(
  criarHandler({
    admin,
    cronSecret: Deno.env.get("CRON_SECRET") ?? "",
    enviarPush,
    titulo: Deno.env.get("APP_NOME") ?? "psico-app",
  }),
);
