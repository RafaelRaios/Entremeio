import { APP_DESCRICAO, APP_NOME } from '../config'

export default function Inicio() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-semibold text-tema">{APP_NOME}</h1>
      <p>{APP_DESCRICAO}</p>
    </main>
  )
}
