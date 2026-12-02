// Edge Function: convidar-paciente
// A psicóloga (logada) envia { nome, cpf, telefone, email }.
// A função cadastra o paciente e o vínculo, cria a conta dele e devolve
// um link de primeiro acesso, onde o paciente define a própria senha.
// O link pode ir por WhatsApp (grátis) ou por e-mail, quando houver SMTP.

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

function soDigitos(s: unknown): string {
  return String(s ?? "").replace(/\D/g, "");
}

function cpfValido(c: string): boolean {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  for (const d of [1, 2]) {
    let soma = 0;
    for (let i = 1; i <= 8 + d; i++) soma += Number(c[i - 1]) * (10 + d - i);
    const resto = ((soma * 10) % 11) % 10;
    if (resto !== Number(c[8 + d])) return false;
  }
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Use POST" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const siteUrl = Deno.env.get("SITE_URL") ?? "http://localhost:3000";

  // Cliente "como a psicóloga": respeita o RLS
  const comoPsicologa = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  // Cliente administrador: só para criar a conta do paciente
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Quem está chamando é psicóloga?
  const { data: { user } } = await comoPsicologa.auth.getUser();
  if (!user) return resposta({ erro: "Faça login." }, 401);

  const { data: psicologa } = await comoPsicologa
    .from("psicologa").select("id, nome").eq("id", user.id).maybeSingle();
  if (!psicologa) return resposta({ erro: "Apenas psicólogas podem cadastrar pacientes." }, 403);

  // 2. Validação dos dados
  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return resposta({ erro: "JSON inválido." }, 400);
  }
  const nome = String(corpo.nome ?? "").trim();
  const email = String(corpo.email ?? "").trim().toLowerCase();
  const cpf = soDigitos(corpo.cpf);
  const telefone = soDigitos(corpo.telefone);

  const erros: string[] = [];
  if (nome.length < 2) erros.push("Nome obrigatório.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erros.push("E-mail inválido.");
  if (!cpfValido(cpf)) erros.push("CPF inválido.");
  if (telefone.length < 10 || telefone.length > 13) erros.push("Telefone inválido (use DDD).");
  if (erros.length) return resposta({ erro: erros.join(" ") }, 400);

  // 3. Cadastra paciente e vínculo como a psicóloga (RLS garante o dono)
  const { data: paciente, error: erroPaciente } = await comoPsicologa
    .from("paciente")
    .insert({ criado_por: user.id, nome, email, cpf, telefone })
    .select("id")
    .single();
  if (erroPaciente) {
    const duplicado = erroPaciente.code === "23505";
    return resposta(
      { erro: duplicado ? "Você já cadastrou um paciente com este CPF ou e-mail." : erroPaciente.message },
      duplicado ? 409 : 400,
    );
  }

  const { error: erroVinculo } = await comoPsicologa
    .from("vinculo")
    .insert({ psicologa_id: user.id, paciente_id: paciente.id });
  if (erroVinculo) {
    await comoPsicologa.from("paciente").delete().eq("id", paciente.id);
    return resposta({ erro: erroVinculo.message }, 400);
  }

  // 4. Cria a conta e gera o link de primeiro acesso.
  //    Conta nova -> link de convite. Conta já existente (paciente de outra
  //    psicóloga) -> link mágico de login, e ligamos o cadastro à conta.
  const redirectTo = `${siteUrl}/definir-senha`;
  let link: string | undefined;

  const convite = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { redirectTo, data: { nome } },
  });

  if (!convite.error) {
    link = convite.data.properties.action_link;
  } else {
    const magico = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: { redirectTo: `${siteUrl}/` },
    });
    if (magico.error) {
      await comoPsicologa.from("vinculo").delete().eq("paciente_id", paciente.id);
      await comoPsicologa.from("paciente").delete().eq("id", paciente.id);
      return resposta({ erro: "Não foi possível gerar o acesso: " + magico.error.message }, 500);
    }
    link = magico.data.properties.action_link;
    await admin.from("paciente").update({ usuario_id: magico.data.user.id }).eq("id", paciente.id);
  }

  // 5. Mensagem pronta para WhatsApp
  const fone = telefone.startsWith("55") ? telefone : `55${telefone}`;
  const primeiroNome = nome.split(" ")[0];
  const mensagem =
    `Olá, ${primeiroNome}! Aqui é ${psicologa.nome}. ` +
    `Criei seu acesso ao nosso app de acompanhamento. ` +
    `Toque no link para definir sua senha (ele expira em pouco tempo):\n${link}`;
  const whatsapp = `https://wa.me/${fone}?text=${encodeURIComponent(mensagem)}`;

  return resposta({ paciente_id: paciente.id, link, whatsapp }, 201);
});
