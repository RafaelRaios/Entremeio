import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import type { TipoPerfil } from '../lib/perfil'
import { destinoDoPerfil } from '../lib/perfil'
import { useSessao } from '../lib/sessao'
import { Aviso, Botao, Carregando, Tela } from './ui'

/** Só mostra a página para quem está logado e tem o papel certo. */
export default function RotaProtegida({ papel, children }: { papel: TipoPerfil; children: ReactNode }) {
  const { carregando, sessao, perfil, erroPerfil, recarregarPerfil, sair } = useSessao()

  if (carregando) return <Carregando />
  if (!sessao) return <Navigate to="/login" replace />

  if (erroPerfil || !perfil) {
    return (
      <Tela>
        <Aviso tipo="erro">Não foi possível carregar sua conta. Confira sua internet.</Aviso>
        <Botao onClick={recarregarPerfil}>Tentar de novo</Botao>
        <Botao variante="secundario" onClick={() => void sair()}>
          Sair
        </Botao>
      </Tela>
    )
  }

  if (perfil.tipo !== papel) return <Navigate to={destinoDoPerfil(perfil)} replace />
  return <>{children}</>
}
