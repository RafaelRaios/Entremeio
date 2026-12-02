import { Link } from 'react-router'

export default function NaoEncontrada() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <Link to="/" className="text-tema underline">
        Voltar ao início
      </Link>
    </main>
  )
}
