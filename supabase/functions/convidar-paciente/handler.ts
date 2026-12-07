// Lógica da Edge Function convidar-paciente (testada em testes/funcoes).
// A psicóloga (logada) envia { nome, cpf, telefone, email }.
// A função cadastra o paciente e o vínculo, cria a conta dele e devolve
// um link de primeiro acesso, onde o paciente define a própria senha.
// O link pode ir por WhatsApp (grátis) ou por e-mail, quando houver SMTP.

import { CORS, type Dependencias, type Handler, resposta } from "../_compartilhado/http.ts";

function soDigitos(s: unknown): string {
  return String(s ?? "").replace(/\D/g, "");
}

export function cpfValido(c: string): boolean {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  for (const d of [1, 2]) {
    let soma = 0;
    for (let i = 1; i <= 8 + d; i++) soma += Number(c[i - 1]) * (10 + d - i);
    const resto = ((soma * 10) % 11) % 10;
    if (resto !== Number(c[8 + d])) return false;
  }
  return true;
}

export function criarHandler({ admin, clienteDoUsuario, siteUrl }: Dependencias): Handler {
  return async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return resposta({ erro: "Use POST" }, 405);

    // 1. Quem está chamando? O servidor de Auth valida o token.
    const { data: { user } } = await clienteDoUsuario(req.headers.get("Authorization") ?? "")
      .auth.getUser();
    if (!user) return resposta({ erro: "Faça login." }, 401);

    // Daqui em diante usamos o cliente de serviço (ignora o RLS), então TODA
    // consulta filtra explicitamente pelo id da psicóloga já verificado.
    // (Pelo cliente do usuário, o PostgREST não reconhecia a sessão no
    // projeto com as chaves novas e a psicóloga recebia 403.)
    const { data: psicologa } = await admin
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

    // 3. Cadastra paciente e vínculo, com a psicóloga verificada como dona
    const { data: paciente, error: erroPaciente } = await admin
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

    const { error: erroVinculo } = await admin
      .from("vinculo")
      .insert({ psicologa_id: user.id, paciente_id: paciente.id });
    if (erroVinculo) {
      await admin.from("paciente").delete().eq("id", paciente.id);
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
        await admin.from("vinculo").delete().eq("paciente_id", paciente.id).eq("psicologa_id", user.id);
        await admin.from("paciente").delete().eq("id", paciente.id);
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
  };
}
