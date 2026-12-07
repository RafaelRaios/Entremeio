import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Aviso } from '../../components/ui'
import type { Atividade, Entrega } from '../../lib/atividades'
import { buscarAtividades, buscarEntregas, dataBr, horaCurta, ROTULO_TIPO } from '../../lib/atividades'
import { supabase } from '../../lib/supabase'

type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'erro' }
  | { tipo: 'pronto'; atividades: Atividade[]; entregas: Entrega[]; temPush: boolean }

/** Seção da página do paciente: notificações ativadas? + atividades passadas. */
export default function AtividadesDoPaciente({ pacienteId, vinculoId }: { pacienteId: number; vinculoId: number }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' })

  useEffect(() => {
    let cancelado = false
    ;(async () => {
      const atividades = await buscarAtividades(vinculoId)
      const [entregas, push] = await Promise.all([
        buscarEntregas(atividades.map((a) => a.id), 200),
        supabase.rpc('paciente_tem_push', { p_paciente: pacienteId }),
      ])
      if (!cancelado) setEstado({ tipo: 'pronto', atividades, entregas, temPush: push.data === true })
    })().catch(() => !cancelado && setEstado({ tipo: 'erro' }))
    return () => {
      cancelado = true
    }
  }, [pacienteId, vinculoId])

  return (
    <section className="flex flex-col gap-3" aria-labelledby="titulo-atividades">
      <h2 id="titulo-atividades" className="text-xl font-semibold">
        Atividades
      </h2>

      {estado.tipo === 'pronto' && (
        <p className="text-base">
          Notificações no celular:{' '}
          <strong>{estado.temPush ? 'ativadas' : 'ainda não ativadas pelo paciente'}</strong>
        </p>
      )}

      <Link
        to={`/p/pacientes/${pacienteId}/atividades/nova?vinculo=${vinculoId}`}
        className="flex min-h-12 items-center justify-center rounded-xl bg-tema px-4 py-3 text-lg font-medium text-white hover:bg-tema-escuro"
      >
        Passar nova atividade
      </Link>

      {estado.tipo === 'carregando' && <p role="status">Carregando…</p>}
      {estado.tipo === 'erro' && <Aviso tipo="erro">Não foi possível carregar as atividades.</Aviso>}
      {estado.tipo === 'pronto' && estado.atividades.length === 0 && (
        <p className="text-tinta/70">Nenhuma atividade ainda.</p>
      )}
      {estado.tipo === 'pronto' && estado.atividades.length > 0 && (
        <ul className="flex flex-col gap-3">
          {estado.atividades.map((a) => {
            const respostas = estado.entregas.filter((e) => e.atividade_id === a.id)
            const naoLidas = respostas.filter((e) => !e.lida_em).length
            const ultima = respostas[0]
            return (
              <li key={a.id}>
                <Link
                  to={`/p/atividades/${a.id}`}
                  className={`flex flex-col gap-1 rounded-xl border-2 bg-white p-4 hover:border-tema ${
                    a.status === 'cancelada' ? 'border-tinta/5 opacity-60' : 'border-tinta/10'
                  }`}
                >
                  <span className="text-lg font-medium">
                    {a.titulo}
                    {naoLidas > 0 && (
                      <span className="ml-2 rounded-full bg-tema px-2 py-0.5 text-sm text-white">
                        {naoLidas} nova{naoLidas > 1 ? 's' : ''}
                      </span>
                    )}
                  </span>
                  <span className="text-base text-tinta/70">
                    {ROTULO_TIPO[a.tipo]} · {a.recorrencia === 'unica' ? 'uma vez' : 'todo dia'}
                    {a.status === 'cancelada' && ' · encerrada'}
                    {a.lembrete.length > 0 &&
                      ` · ${a.lembrete
                        .filter((l) => l.ativo)
                        .map((l) => horaCurta(l.hora))
                        .join(', ')}`}
                  </span>
                  <span className="text-base text-tinta/70">
                    Última resposta: {ultima ? dataBr(ultima.referente_a) : '—'}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
