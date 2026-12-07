export type TipoPerfil = 'psicologa' | 'paciente' | 'desconhecido'

export type Perfil = {
  tipo: TipoPerfil
  nome?: string
  /** Só para paciente: já aceitou o termo de consentimento. */
  consentiu?: boolean
}

/** Para onde cada tipo de conta vai depois do login. */
export function destinoDoPerfil(perfil: Perfil): string {
  switch (perfil.tipo) {
    case 'psicologa':
      return '/p'
    case 'paciente':
      return '/'
    default:
      return '/sem-acesso'
  }
}
