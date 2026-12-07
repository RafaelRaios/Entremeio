// Liga um handler ao Supabase de verdade (Deno.serve + clientes reais).

import { createClient } from "npm:@supabase/supabase-js@2";
import type { Dependencias, Handler } from "./http.ts";

export function servir(criar: (deps: Dependencias) => Handler) {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const siteUrl = (Deno.env.get("SITE_URL") ?? "http://localhost:3000").replace(/\/+$/, "");

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const clienteDoUsuario = (authorization: string) =>
    createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

  Deno.serve(criar({ admin, clienteDoUsuario, siteUrl }));
}
