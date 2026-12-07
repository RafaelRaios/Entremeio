import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Aviso, Botao, Tela } from '../../components/ui'
import type { Atividade, Entrega } from '../../lib/atividades'
import { buscarAtividade, buscarEntregas, dataBr, enviarResposta, hojeLocal } from '../../lib/atividades'
import { supabase } from '../../lib/supabase'

type Dados = { atividade: Atividade; entregas: Entrega[] }

export default function AtividadePaciente() {
  const id = Number(useParams().id)
  const [busca, setBusca] = useSearchParams()
  const [dados, setDados] = useState<Dados | null | 'erro' | 'carregando'>('carregando')

  const carregar = useCallback(() => {
    ;(async () => {
      const atividade = await buscarAtividade(id)
      setDados(atividade ? { atividade, entregas: await buscarEntregas([id]) } : null)
    })().catch(() => setDados('erro'))
  }, [id])

  useEffect(carregar, [carregar])

  // Aberta por uma notificação (?envio=ID): registra a abertura e limpa a URL.
  useEffect(() => {
    const envio = Number(busca.get('envio'))
    if (!envio) return
    void supabase.rpc('marcar_notificacao_aberta', { p_envio: envio })
    setBusca({}, { replace: true })
  }, [busca, setBusca])

  if (dados === 'carregando') {
    return (
      <Tela>
        <p role="status">Carregando…</p>
      </Tela>
    )
  }
  if (dados === 'erro' || dados === null || dados.atividade.status === 'cancelada') {
    return (
      <Tela titulo="Atividade">
        <Aviso tipo="erro">
          {dados === 'erro' ? 'Não foi possível carregar. Confira sua internet.' : 'Esta atividade não está mais disponível.'}
        </Aviso>
        <Link to="/" className="min-h-12 text-center text-tema underline">
          ← Voltar ao início
        </Link>
      </Tela>
    )
  }

  const { atividade: a, entregas } = dados
  const hoje = entregas.find((e) => e.referente_a === hojeLocal())
  const jaRespondeu = a.recorrencia === 'unica' ? entregas.length > 0 : !!hoje

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 p-6">
      <Link to="/" className="min-h-12 content-center text-base text-tema underline">
        ← Suas atividades
      </Link>
      <h1 className="text-2xl font-semibold text-tema">{a.titulo}</h1>
      {a.instrucoes && <p className="whitespace-pre-line">{a.instrucoes}</p>}
      {a.link && (
        <a
          href={a.link}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-12 items-center justify-center rounded-xl border-2 border-tema bg-white px-4 py-3 text-lg font-medium text-tema"
        >
          Abrir o link ↗
        </a>
      )}

      {jaRespondeu ? (
        <Aviso tipo="ok">
          {a.recorrencia === 'unica' ? 'Você já respondeu esta atividade.' : 'Você já registrou hoje. Até amanhã!'}
        </Aviso>
      ) : (
        <Responder atividade={a} aoEnviar={carregar} />
      )}

      {entregas.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="t-historico">
          <h2 id="t-historico" className="text-xl font-semibold">
            Seus registros
          </h2>
          <ul className="flex flex-col gap-3">
            {entregas.map((e) => (
              <li key={e.id} className="flex flex-col gap-1 rounded-xl border-2 border-tinta/10 bg-white p-4">
                <span className="text-base text-tinta/70">{dataBr(e.referente_a)}</span>
                {a.tipo === 'lembrete' && <span className="font-medium">{e.respostas.feito ? '✓ Fiz' : '✗ Não fiz'}</span>}
                {e.texto && <p className="whitespace-pre-line">{e.texto}</p>}
                {e.comentario_psicologa && (
                  <p className="mt-2 rounded-lg bg-tema/10 p-3">
                    <span className="block text-base font-medium text-tema">Sua psicóloga:</span>
                    {e.comentario_psicologa}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function Responder({ atividade, aoEnviar }: { atividade: Atividade; aoEnviar: () => void }) {
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function enviar(resposta: { feito?: boolean; texto?: string }) {
    setEnviando(true)
    setErro(null)
    try {
      await enviarResposta(atividade.id, resposta)
      aoEnviar()
    } catch (e) {
      setErro((e as Error).message)
      setEnviando(false)
    }
  }

  if (atividade.tipo === 'lembrete') {
    return (
      <section className="flex flex-col gap-3" aria-label="Responder">
        <p className="font-medium">{atividade.recorrencia === 'unica' ? 'Você fez?' : 'Você fez hoje?'}</p>
        <div className="grid grid-cols-2 gap-3">
          <Botao onClick={() => void enviar({ feito: true })} disabled={enviando}>
            Fiz
          </Botao>
          <Botao variante="secundario" onClick={() => void enviar({ feito: false })} disabled={enviando}>
            Não fiz
          </Botao>
        </div>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
      </section>
    )
  }

  if (atividade.tipo === 'texto') {
    return (
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!texto.trim()) return setErro('Escreva sua resposta antes de enviar.')
          void enviar({ texto: texto.trim() })
        }}
      >
        <label htmlFor="resposta" className="font-medium">
          Sua resposta
        </label>
        <textarea
          id="resposta"
          rows={8}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="rounded-xl border-2 border-tinta/30 bg-white px-4 py-3 text-lg"
        />
        <p className="text-base text-tinta/70">Só você e sua psicóloga veem o que você escreve.</p>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao type="submit" disabled={enviando}>
          {enviando ? 'Enviando…' : 'Enviar'}
        </Botao>
      </form>
    )
  }

  return <p className="text-tinta/70">Este tipo de atividade ainda não pode ser respondido pelo app.</p>
}
