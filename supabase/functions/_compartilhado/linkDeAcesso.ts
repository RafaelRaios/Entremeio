// Link de acesso que mandamos ao paciente (WhatsApp/cópia).
//
// Não mandamos o action_link do Supabase direto: ele gasta o token no
// primeiro GET, e o WhatsApp (prévia do link) ou um antivírus abrem o link
// antes do paciente, que então encontra "link expirado". Mandamos para uma
// página do app (/entrar) que só usa o token quando o paciente toca em
// "Continuar" (supabase.auth.verifyOtp com token_hash).

export type TipoDeLink = "invite" | "magiclink" | "recovery";

export function linkDeAcesso(siteUrl: string, tokenHash: string, tipo: TipoDeLink): string {
  const url = new URL(`${siteUrl}/entrar`);
  url.searchParams.set("token", tokenHash);
  url.searchParams.set("tipo", tipo);
  return url.toString();
}
