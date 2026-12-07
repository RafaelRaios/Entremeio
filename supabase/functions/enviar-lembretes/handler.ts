// Lógica da Edge Function enviar-lembretes (testada em testes/funcoes).
// Chamada pelo pg_cron a cada 5 minutos com "Authorization: Bearer <CRON_SECRET>".
// Envia por push os lembretes devidos (função SQL lembretes_devidos) e registra
// cada envio em envio_notificacao, para medir se a paciente abriu.
// Não registra em log nenhuma mensagem nem dado da paciente.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { type Handler, resposta } from "../_compartilhado/http.ts";

export type Inscricao = { id: number; endpoint: string; p256dh: string; auth: string };

/** Resultado de um envio: a inscrição pode ter expirado (o aparelho desinstalou o app). */
export type ResultadoPush = "ok" | "expirada" | "falha";
export type EnviarPush = (inscricao: Inscricao, payload: string) => Promise<ResultadoPush>;

export type DependenciasLembretes = {
  admin: SupabaseClient;
  cronSecret: string;
  enviarPush: EnviarPush;
  /** Título genérico da notificação (aparece na tela bloqueada). */
  titulo: string;
  /** Relógio (nos testes, um horário fixo). */
  agora?: () => Date;
};

type Devido = { lembrete_id: number; atividade_id: number; usuario_id: string; mensagem: string };

/** Compara sem atalho, para não vazar o segredo pelo tempo de resposta. */
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

export function criarHandler(
  { admin, cronSecret, enviarPush, titulo, agora = () => new Date() }: DependenciasLembretes,
): Handler {
  return async (req) => {
    if (req.method !== "POST") return resposta({ erro: "Use POST" }, 405);
    const autorizacao = req.headers.get("Authorization") ?? "";
    if (!cronSecret || !iguais(autorizacao, `Bearer ${cronSecret}`)) {
      return resposta({ erro: "Não autorizado." }, 401);
    }

    const instante = agora().toISOString();
    const { data, error } = await admin.rpc("lembretes_devidos", { p_agora: instante });
    if (error) return resposta({ erro: "Falha ao buscar lembretes." }, 500);
    const devidos = (data ?? []) as Devido[];

    let notificacoes = 0;
    let falhas = 0;
    let removidas = 0;

    for (const d of devidos) {
      // Marca como enviado hoje ANTES de enviar: se o cron rodar de novo durante o
      // envio, o lembrete não sai duas vezes.
      await admin.from("lembrete").update({ ultimo_envio: instante }).eq("id", d.lembrete_id);

      const { data: envio, error: erroEnvio } = await admin
        .from("envio_notificacao")
        .insert({ lembrete_id: d.lembrete_id })
        .select("id")
        .single();
      if (erroEnvio || !envio) {
        falhas++;
        continue;
      }

      const { data: inscricoes } = await admin
        .from("inscricao_push")
        .select("id, endpoint, p256dh, auth")
        .eq("usuario_id", d.usuario_id);

      const payload = JSON.stringify({
        title: titulo,
        body: d.mensagem,
        url: `/a/${d.atividade_id}?envio=${envio.id}`,
        envio_id: envio.id,
      });

      for (const inscricao of (inscricoes ?? []) as Inscricao[]) {
        const r = await enviarPush(inscricao, payload);
        if (r === "ok") notificacoes++;
        else if (r === "expirada") {
          await admin.from("inscricao_push").delete().eq("id", inscricao.id);
          removidas++;
        } else falhas++;
      }
    }

    return resposta({ lembretes: devidos.length, notificacoes, falhas, removidas });
  };
}
