import { useId } from 'react'
import type { NovoLembrete } from '../lib/atividades'
import { DIAS, SUGESTOES_LEMBRETE, TODOS_OS_DIAS } from '../lib/atividades'

/** Lista editável de horários de notificação (hora, dias da semana e mensagem). */
export default function EditorLembretes({
  lembretes,
  onChange,
}: {
  lembretes: NovoLembrete[]
  onChange: (l: NovoLembrete[]) => void
}) {
  const id = useId()
  const atualizar = (i: number, parcial: Partial<NovoLembrete>) =>
    onChange(lembretes.map((l, j) => (j === i ? { ...l, ...parcial } : l)))

  return (
    <div className="flex flex-col gap-4">
      {lembretes.map((l, i) => (
        <fieldset key={i} className="flex flex-col gap-3 rounded-xl border-2 border-tinta/10 bg-white p-4">
          <legend className="px-1 text-base font-medium">Notificação {i + 1}</legend>
          <div className="flex items-end gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-hora-${i}`} className="text-base">
                Horário
              </label>
              <input
                id={`${id}-hora-${i}`}
                type="time"
                required
                value={l.hora}
                onChange={(e) => atualizar(i, { hora: e.target.value })}
                className="min-h-12 rounded-xl border-2 border-tinta/30 bg-white px-3 text-lg"
              />
            </div>
            <button
              type="button"
              onClick={() => onChange(lembretes.filter((_, j) => j !== i))}
              className="ml-auto min-h-12 rounded-xl px-3 text-base text-red-800 underline"
            >
              Remover
            </button>
          </div>
          <div role="group" aria-label="Dias da semana" className="flex flex-wrap gap-2">
            {DIAS.map((nome, dia) => {
              const marcado = l.dias_semana.includes(dia)
              return (
                <button
                  key={nome}
                  type="button"
                  aria-pressed={marcado}
                  onClick={() =>
                    atualizar(i, {
                      dias_semana: marcado ? l.dias_semana.filter((d) => d !== dia) : [...l.dias_semana, dia].sort(),
                    })
                  }
                  className={`min-h-11 min-w-12 rounded-lg border-2 px-2 text-base ${
                    marcado ? 'border-tema bg-tema text-white' : 'border-tinta/20 bg-white text-tinta'
                  }`}
                >
                  {nome}
                </button>
              )
            })}
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-msg-${i}`} className="text-base">
              Mensagem da notificação
            </label>
            <input
              id={`${id}-msg-${i}`}
              required
              maxLength={120}
              value={l.mensagem}
              onChange={(e) => atualizar(i, { mensagem: e.target.value })}
              className="min-h-12 rounded-xl border-2 border-tinta/30 bg-white px-4 text-lg"
            />
          </div>
        </fieldset>
      ))}

      <p className="text-base text-tinta/70">
        A mensagem aparece na tela bloqueada do celular. Use textos genéricos, sem informação clínica.
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onChange([...lembretes, { hora: '20:00', mensagem: '', dias_semana: TODOS_OS_DIAS }])}
          className="min-h-11 rounded-lg border-2 border-tema px-3 text-base text-tema"
        >
          + Adicionar horário
        </button>
        {SUGESTOES_LEMBRETE.map((s) => (
          <button
            key={s.hora}
            type="button"
            onClick={() => onChange([...lembretes, { ...s }])}
            className="min-h-11 rounded-lg border-2 border-tinta/20 px-3 text-base"
          >
            Sugestão {s.hora}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Confere os lembretes antes de salvar; devolve a mensagem de erro ou null. */
export function validarLembretes(lembretes: NovoLembrete[]): string | null {
  for (const [i, l] of lembretes.entries()) {
    if (!/^\d{2}:\d{2}$/.test(l.hora)) return `Escolha o horário da notificação ${i + 1}.`
    if (l.dias_semana.length === 0) return `Escolha ao menos um dia na notificação ${i + 1}.`
    if (!l.mensagem.trim()) return `Escreva a mensagem da notificação ${i + 1}.`
  }
  return null
}
