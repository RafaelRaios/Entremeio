export type TipoPerfil = 'psicologa' | 'paciente' | 'desconhecido'

export type Perfil = {
  tipo: TipoPerfil
  nome?: string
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
