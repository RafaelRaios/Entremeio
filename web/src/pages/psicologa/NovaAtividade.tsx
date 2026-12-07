import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import EditorLembretes, { validarLembretes } from '../../components/EditorLembretes'
import { Aviso, Botao, Campo } from '../../components/ui'
import type { NovoLembrete } from '../../lib/atividades'
import { criarAtividade } from '../../lib/atividades'
import LayoutPsicologa from './LayoutPsicologa'

type Tipo = 'lembrete' | 'texto'

const OPCOES_TIPO: { valor: Tipo; titulo: string; descricao: string }[] = [
  { valor: 'lembrete', titulo: 'Lembrete', descricao: 'O paciente marca se fez ou não.' },
  { valor: 'texto', titulo: 'Escrita', descricao: 'O paciente escreve uma resposta.' },
]

export default function NovaAtividade() {
  const { id } = useParams()
  const [busca] = useSearchParams()
  const vinculoId = Number(busca.get('vinculo'))
  const navegar = useNavigate()
  const voltar = { para: `/p/pacientes/${id}`, rotulo: 'Paciente' }

  const [tipo, setTipo] = useState<Tipo>('lembrete')
  const [titulo, setTitulo] = useState('')
  const [instrucoes, setInstrucoes] = useState('')
  const [link, setLink] = useState('')
  const [recorrencia, setRecorrencia] = useState<'diaria' | 'unica'>('diaria')
  const [lembretes, setLembretes] = useState<NovoLembrete[]>([])
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function salvar(evento: FormEvent) {
    evento.preventDefault()
    const linkLimpo = link.trim()
    const problema = !titulo.trim()
      ? 'Dê um título à atividade.'
      : linkLimpo && !/^https?:\/\/\S+$/i.test(linkLimpo)
        ? 'O link precisa começar com http:// ou https://'
        : validarLembretes(lembretes)
    setErro(problema)
    if (problema) return

    setSalvando(true)
    try {
      const atividadeId = await criarAtividade({
        vinculoId,
        tipo,
        titulo: titulo.trim(),
        instrucoes,
        link: linkLimpo,
        recorrencia,
        lembretes: lembretes.map((l) => ({ ...l, mensagem: l.mensagem.trim() })),
      })
      navegar(`/p/atividades/${atividadeId}`, { replace: true })
    } catch {
      setErro('Não foi possível salvar. Confira os dados e sua internet.')
      setSalvando(false)
    }
  }

  if (!vinculoId) {
    return (
      <LayoutPsicologa titulo="Nova atividade" voltar={voltar}>
        <Aviso tipo="erro">Abra esta tela pela página do paciente.</Aviso>
      </LayoutPsicologa>
    )
  }

  return (
    <LayoutPsicologa titulo="Nova atividade" voltar={voltar}>
      <form onSubmit={salvar} className="flex flex-col gap-5" noValidate>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-medium">Tipo</legend>
          {OPCOES_TIPO.map((o) => (
            <label
              key={o.valor}
              className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 p-3 ${
                tipo === o.valor ? 'border-tema bg-tema/10' : 'border-tinta/15 bg-white'
              }`}
            >
              <input
                type="radio"
                name="tipo"
                value={o.valor}
                checked={tipo === o.valor}
                onChange={() => setTipo(o.valor)}
                className="size-5 accent-tema"
              />
              <span>
                <span className="block font-medium">{o.titulo}</span>
                <span className="block text-base text-tinta/70">{o.descricao}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <Campo
          rotulo="Título"
          ajuda={tipo === 'lembrete' ? 'Ex.: Caminhar 20 minutos' : 'Ex.: Escreva três coisas boas do seu dia'}
          required
          maxLength={120}
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />

        <div className="flex flex-col gap-1">
          <label htmlFor="instrucoes" className="font-medium">
            Instruções (opcional)
          </label>
          <textarea
            id="instrucoes"
            rows={3}
            value={instrucoes}
            onChange={(e) => setInstrucoes(e.target.value)}
            className="rounded-xl border-2 border-tinta/30 bg-white px-4 py-2 text-lg"
          />
        </div>

        <Campo
          rotulo="Link (opcional)"
          ajuda="Um vídeo, áudio ou texto para o paciente abrir."
          type="url"
          inputMode="url"
          placeholder="https://"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-medium">Repetição</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['diaria', 'Todo dia'],
                ['unica', 'Uma vez só'],
              ] as const
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                aria-pressed={recorrencia === valor}
                onClick={() => setRecorrencia(valor)}
                className={`min-h-12 rounded-xl border-2 text-lg ${
                  recorrencia === valor ? 'border-tema bg-tema text-white' : 'border-tinta/20 bg-white'
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>
        </fieldset>

        <section className="flex flex-col gap-2" aria-labelledby="titulo-notificacoes">
          <h2 id="titulo-notificacoes" className="font-medium">
            Notificações
          </h2>
          <p className="text-base text-tinta/70">
            Escolha os horários em que o celular do paciente vai lembrar desta atividade. O lembrete não sai
            se ele já tiver respondido no dia.
          </p>
          <EditorLembretes lembretes={lembretes} onChange={setLembretes} />
        </section>

        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao type="submit" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Passar atividade'}
        </Botao>
      </form>
    </LayoutPsicologa>
  )
}
