// Lógica da Edge Function reenviar-acesso (testada em testes/funcoes).
// A psicóloga (logada) envia { paciente_id }.
// Se o paciente é dela, a função gera um novo link para ele definir a senha
// (o anterior expirou ou se perdeu) e devolve { link, whatsapp }.
// Não registra em log nenhum dado do paciente.

import { CORS, type Dependencias, type Handler, resposta } from "../_compartilhado/http.ts";

type PacienteDoVinculo = {
  id: number;
  nome: string;
  email: string | null;
  telefone: string | null;
  usuario_id: string | null;
};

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

    // 2. O paciente é desta psicóloga? O filtro por psicologa_id garante: se não for, não aparece.
    const { data: vinculo } = await admin
      .from("vinculo")
      .select("id, paciente:paciente_id ( id, nome, email, telefone, usuario_id )")
      .eq("psicologa_id", user.id)
      .eq("paciente_id", pacienteId)
      .limit(1)
      .maybeSingle();

    const paciente = (vinculo?.paciente ?? null) as unknown as PacienteDoVinculo | null;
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
  };
}
