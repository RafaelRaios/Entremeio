// Edge Function: reenviar-acesso
// A psicóloga (logada) envia { paciente_id }.
// Se o paciente é dela, a função gera um novo link para ele definir a senha
// (o anterior expirou ou se perdeu) e devolve { link, whatsapp }.
// Não registra em log nenhum dado do paciente.

import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Use POST" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const siteUrl = (Deno.env.get("SITE_URL") ?? "http://localhost:3000").replace(/\/+$/, "");

  // Cliente "como a psicóloga": respeita o RLS
  const comoPsicologa = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  // Cliente administrador: só para gerar o link
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Quem está chamando é psicóloga?
  const { data: { user } } = await comoPsicologa.auth.getUser();
  if (!user) return resposta({ erro: "Faça login." }, 401);

  const { data: psicologa } = await comoPsicologa
    .from("psicologa").select("id, nome").eq("id", user.id).maybeSingle();
  if (!psicologa) return resposta({ erro: "Apenas psicólogas podem gerar links." }, 403);

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return resposta({ erro: "JSON inválido." }, 400);
  }
  const pacienteId = Number(corpo.paciente_id);
  if (!Number.isInteger(pacienteId) || pacienteId <= 0) {
    return resposta({ erro: "Paciente inválido." }, 400);
  }

  // 2. O paciente é desta psicóloga? Via RLS: se não for, simplesmente não aparece.
  const { data: vinculo } = await comoPsicologa
    .from("vinculo")
    .select("id, paciente:paciente_id ( id, nome, email, telefone, usuario_id )")
    .eq("psicologa_id", user.id)
    .eq("paciente_id", pacienteId)
    .limit(1)
    .maybeSingle();

  const paciente = vinculo?.paciente as unknown as
    | { id: number; nome: string; email: string | null; telefone: string | null; usuario_id: string | null }
    | null
    | undefined;
  if (!paciente) return resposta({ erro: "Paciente não encontrado." }, 404);
  if (!paciente.email) return resposta({ erro: "Este paciente não tem e-mail cadastrado." }, 400);

  // 3. Gera o link. Com conta: link de recuperação (define nova senha).
  //    Sem conta (ex.: conta apagada): convite novo.
  const redirectTo = `${siteUrl}/definir-senha`;
  let gerado = await admin.auth.admin.generateLink({
    type: "recovery",
    email: paciente.email,
    options: { redirectTo },
  });
  if (gerado.error) {
    gerado = await admin.auth.admin.generateLink({
      type: "invite",
      email: paciente.email,
      options: { redirectTo, data: { nome: paciente.nome } },
    });
  }
  if (gerado.error) {
    return resposta({ erro: "Não foi possível gerar o link. Tente de novo em alguns minutos." }, 500);
  }
  const link = gerado.data.properties.action_link;

  // Garante a ligação cadastro <-> conta (caso o convite tenha criado a conta agora).
  if (!paciente.usuario_id && gerado.data.user?.id) {
    await admin.from("paciente").update({ usuario_id: gerado.data.user.id }).eq("id", paciente.id);
  }

  // 4. Mensagem pronta para WhatsApp
  const telefone = String(paciente.telefone ?? "").replace(/\D/g, "");
  let whatsapp: string | null = null;
  if (telefone.length >= 10) {
    const fone = telefone.startsWith("55") ? telefone : `55${telefone}`;
    const primeiroNome = paciente.nome.split(" ")[0];
    const mensagem =
      `Olá, ${primeiroNome}! Aqui é ${psicologa.nome}. ` +
      `Segue um novo link para você acessar o nosso app de acompanhamento e definir sua senha ` +
      `(ele expira em pouco tempo):\n${link}`;
    whatsapp = `https://wa.me/${fone}?text=${encodeURIComponent(mensagem)}`;
  }

  return resposta({ link, whatsapp });
});
