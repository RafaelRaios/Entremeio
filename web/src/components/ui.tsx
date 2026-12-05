import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import { useId } from 'react'

export function Tela({ titulo, children }: { titulo?: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-6">
      {titulo && <h1 className="text-2xl font-semibold text-tema">{titulo}</h1>}
      {children}
    </main>
  )
}

type PropsBotao = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: 'principal' | 'secundario'
}

export function Botao({ variante = 'principal', className = '', ...props }: PropsBotao) {
  const estilo =
    variante === 'principal'
      ? 'bg-tema text-white hover:bg-tema-escuro disabled:opacity-60'
      : 'border-2 border-tema text-tema hover:bg-tema/10 disabled:opacity-60'
  return (
    <button
      className={`min-h-12 w-full rounded-xl px-4 py-3 text-lg font-medium ${estilo} ${className}`}
      {...props}
    />
  )
}

type PropsCampo = InputHTMLAttributes<HTMLInputElement> & { rotulo: string; ajuda?: string }

export function Campo({ rotulo, ajuda, ...props }: PropsCampo) {
  const id = useId()
  const idAjuda = `${id}-ajuda`
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {rotulo}
      </label>
      <input
        id={id}
        aria-describedby={ajuda ? idAjuda : undefined}
        className="min-h-12 rounded-xl border-2 border-tinta/30 bg-white px-4 py-2 text-lg focus:border-tema"
        {...props}
      />
      {ajuda && (
        <p id={idAjuda} className="text-base text-tinta/70">
          {ajuda}
        </p>
      )}
    </div>
  )
}

export function Aviso({ tipo, children }: { tipo: 'erro' | 'ok'; children: ReactNode }) {
  const estilo =
    tipo === 'erro' ? 'border-red-700 bg-red-50 text-red-900' : 'border-tema bg-white text-tinta'
  return (
    <p role={tipo === 'erro' ? 'alert' : 'status'} className={`rounded-xl border-l-4 p-4 ${estilo}`}>
      {children}
    </p>
  )
}

export function Carregando() {
  return (
    <Tela>
      <p role="status" className="text-center text-tinta/70">
        Carregando…
      </p>
    </Tela>
  )
}
