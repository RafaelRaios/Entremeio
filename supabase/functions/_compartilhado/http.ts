// Utilitários das Edge Functions. Sem dependências de Deno nem de npm, para que
// os testes (Node) possam importar os handlers diretamente.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

/** O que um handler recebe de fora (no Supabase: clientes reais; nos testes: simulados). */
export type Dependencias = {
  /** Cliente "como quem chamou": respeita o RLS. */
  clienteDoUsuario: (authorization: string) => SupabaseClient;
  /** Cliente administrador (service role): ignora o RLS. Usar o mínimo possível. */
  admin: SupabaseClient;
  /** Endereço do site, sem barra no final. */
  siteUrl: string;
};

export type Handler = (req: Request) => Promise<Response>;
