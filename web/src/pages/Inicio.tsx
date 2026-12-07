import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Aviso } from '../components/ui'
import type { Atividade, Entrega } from '../lib/atividades'
import { buscarAtividades, buscarEntregas, hojeLocal } from '../lib/atividades'
import { useSessao } from '../lib/sessao'
import { AtivarNotificacoes } from './paciente/Configuracoes'
import TermoConsentimento from './paciente/TermoConsentimento'

type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'erro' }
  | { tipo: 'pronto'; atividades: Atividade[]; entregas: Entrega[] }

// Área da paciente: atividades passadas pela psicóloga.
export default function Inicio() {
  const { perfil, sessao } = useSessao()
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' })
  const consentiu = perfil?.consentiu === true

  useEffect(() => {
    if (!consentiu) return
    let cancelado = false
    ;(async () => {
      const atividades = (await buscarAtividades()).filter((a) => a.status !== 'cancelada')
      const entregas = await buscarEntregas(atividades.map((a) => a.id), 200)
      if (!cancelado) setEstado({ tipo: 'pronto', atividades, entregas })
    })().catch(() => !cancelado && setEstado({ tipo: 'erro' }))
    return () => {
      cancelado = true
    }
  }, [consentiu])

  if (!consentiu) return <TermoConsentimento />

  const hoje = hojeLocal()
  const situacao = (a: Atividade, entregas: Entrega[]) => {
    const minhas = entregas.filter((e) => e.atividade_id === a.id)
    if (a.recorrencia === 'unica') return minhas.length ? 'Respondida' : 'Pendente'
    return minhas.some((e) => e.referente_a === hoje) ? 'Feita hoje' : 'Pendente hoje'
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
      <header className="flex items-center justify-between px-6 py-4">
        <h1 className="text-2xl font-semibold text-tema">Olá, {perfil?.nome?.split(' ')[0]}</h1>
        <Link to="/configuracoes" className="min-h-12 content-center text-base text-tema underline">
          Configurações
        </Link>
      </header>
      <main className="flex flex-col gap-5 px-6 pb-8">
        <AtivarNotificacoes usuarioId={sessao?.user.id ?? ''} compacto />

        <section className="flex flex-col gap-3" aria-labelledby="t-atividades">
          <h2 id="t-atividades" className="text-xl font-semibold">
            Suas atividades
          </h2>
          {estado.tipo === 'carregando' && <p role="status">Carregando…</p>}
          {estado.tipo === 'erro' && <Aviso tipo="erro">Não foi possível carregar. Confira sua internet.</Aviso>}
          {estado.tipo === 'pronto' && estado.atividades.length === 0 && (
            <p className="text-tinta/70">Sua psicóloga ainda não passou atividades. Elas aparecem aqui.</p>
          )}
          {estado.tipo === 'pronto' && (
            <ul className="flex flex-col gap-3">
              {estado.atividades.map((a) => {
                const s = situacao(a, estado.entregas)
                const feito = s === 'Feita hoje' || s === 'Respondida'
                return (
                  <li key={a.id}>
                    <Link
                      to={`/a/${a.id}`}
                      className={`flex items-center justify-between gap-3 rounded-xl border-2 p-4 ${
                        feito ? 'border-tinta/10 bg-white/60' : 'border-tema bg-white'
                      }`}
                    >
                      <span className="text-lg font-medium">{a.titulo}</span>
                      <span className={`shrink-0 text-base ${feito ? 'text-tinta/60' : 'font-medium text-tema'}`}>
                        {feito ? `✓ ${s}` : s}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
