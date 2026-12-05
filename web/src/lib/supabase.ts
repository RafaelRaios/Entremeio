import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const chaveAnon = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !chaveAnon) {
  throw new Error('Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja web/.env.example).')
}

/**
 * Erro que o Supabase devolve na URL quando um link de e-mail expirou ou já foi usado
 * (ex.: #error=access_denied&error_code=otp_expired). Lido antes de criar o cliente,
 * que limpa a URL.
 */
export const erroLinkNaUrl: string | null = (() => {
  const params = new URLSearchParams(window.location.hash.slice(1))
  const query = new URLSearchParams(window.location.search)
  return params.get('error_code') ?? params.get('error') ?? query.get('error_code') ?? query.get('error')
})()

export const supabase = createClient(url, chaveAnon, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})
