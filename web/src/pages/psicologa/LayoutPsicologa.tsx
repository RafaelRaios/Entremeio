import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { APP_NOME } from '../../config'
import { useSessao } from '../../lib/sessao'

/** Moldura das telas da psicóloga: topo com o nome do app e "Sair". */
export default function LayoutPsicologa({
  titulo,
  voltar,
  children,
}: {
  titulo: string
  voltar?: { para: string; rotulo: string }
  children: ReactNode
}) {
  const { sair } = useSessao()
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-tinta/10 px-6 py-4">
        <Link to="/p" className="text-lg font-semibold text-tema">
          {APP_NOME}
        </Link>
        <button
          type="button"
          onClick={() => void sair()}
          className="min-h-12 rounded-xl px-3 text-base text-tema underline"
        >
          Sair
        </button>
      </header>
      <main className="flex flex-col gap-6 p-6">
        {voltar && (
          <Link to={voltar.para} className="text-base text-tema underline">
            ← {voltar.rotulo}
          </Link>
        )}
        <h1 className="text-2xl font-semibold">{titulo}</h1>
        {children}
      </main>
    </div>
  )
}
