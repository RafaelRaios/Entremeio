import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router'
import EditorLembretes, { validarLembretes } from '../../components/EditorLembretes'
import { Aviso, Botao } from '../../components/ui'
import type { Atividade, Entrega, NovoLembrete } from '../../lib/atividades'
import { buscarAtividade, buscarEntregas, dataBr, descreverDias, horaCurta, ROTULO_TIPO } from '../../lib/atividades'
import { supabase } from '../../lib/supabase'
import LayoutPsicologa from './LayoutPsicologa'

type Dados = {
  atividade: Atividade
  entregas: Entrega[]
  pacienteId: number | null
  envios: { enviadas: number; abertas: number }
}

async function carregar(id: number): Promise<Dados | null> {
  const atividade = await buscarAtividade(id)
  if (!atividade) return null
  const desde = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString()
  const [entregas, vinculo, envios] = await Promise.all([
    buscarEntregas([id]),
    supabase.from('vinculo').select('paciente_id').eq('id', atividade.vinculo_id).maybeSingle(),
    supabase
      .from('envio_notificacao')
      .select('aberto_em, lembrete!inner(atividade_id)')
      .eq('lembrete.atividade_id', id)
      .gte('enviado_em', desde),
  ])
  const lista = (envios.data ?? []) as { aberto_em: string | null }[]
  return {
    atividade,
    entregas,
    pacienteId: (vinculo.data as { paciente_id: number } | null)?.paciente_id ?? null,
    envios: { enviadas: lista.length, abertas: lista.filter((e) => e.aberto_em).length },
  }
}

export default function AtividadePsicologa() {
  const id = Number(useParams().id)
  const [dados, setDados] = useState<Dados | null | 'erro' | 'carregando'>('carregando')
  const [aviso, setAviso] = useState<string | null>(null)
  const [novos, setNovos] = useState<NovoLembrete[]>([])

  const recarregar = useCallback(() => {
    carregar(id)
      .then(setDados)
      .catch(() => setDados('erro'))
  }, [id])

  useEffect(recarregar, [recarregar])

  // Abrir a página marca as respostas como lidas.
  useEffect(() => {
    if (typeof dados !== 'object' || !dados) return
    const naoLidas = dados.entregas.filter((e) => !e.lida_em).map((e) => e.id)
    if (naoLidas.length) void supabase.from('entrega').update({ lida_em: new Date().toISOString() }).in('id', naoLidas)
  }, [dados])

  const voltar = {
    para: typeof dados === 'object' && dados?.pacienteId ? `/p/pacientes/${dados.pacienteId}` : '/p',
    rotulo: 'Paciente',
  }

  if (dados === 'carregando') {
    return (
      <LayoutPsicologa titulo="Atividade" voltar={voltar}>
        <p role="status">Carregando…</p>
      </LayoutPsicologa>
    )
  }
  if (dados === 'erro' || dados === null) {
    return (
      <LayoutPsicologa titulo="Atividade" voltar={voltar}>
        <Aviso tipo="erro">
          {dados === null ? 'Atividade não encontrada.' : 'Não foi possível carregar. Confira sua internet.'}
        </Aviso>
      </LayoutPsicologa>
    )
  }

  const { atividade: a, entregas, envios } = dados
  const encerrada = a.status === 'cancelada'

  async function executar(acao: () => PromiseLike<{ error: unknown }>, sucesso: string) {
    const { error } = await acao()
    setAviso(error ? 'Não foi possível salvar. Tente de novo.' : sucesso)
    recarregar()
  }

  async function salvarNovos() {
    const problema = validarLembretes(novos)
    if (problema) return setAviso(problema)
    await executar(
      () =>
        supabase.from('lembrete').insert(
          novos.map((l) => ({ atividade_id: a.id, hora: l.hora, mensagem: l.mensagem.trim(), dias_semana: l.dias_semana })),
        ),
      'Horários adicionados.',
    )
    setNovos([])
  }

  return (
    <LayoutPsicologa titulo={a.titulo} voltar={voltar}>
      <div className="flex flex-col gap-1 text-base text-tinta/80">
        <span>
          {ROTULO_TIPO[a.tipo]} · {a.recorrencia === 'unica' ? 'uma vez só' : 'todo dia'}
          {encerrada && ' · encerrada'}
          {a.status === 'entregue' && ' · respondida'}
        </span>
        {a.instrucoes && <p className="whitespace-pre-line text-tinta">{a.instrucoes}</p>}
        {a.link && (
          <a href={a.link} target="_blank" rel="noopener noreferrer" className="break-all text-tema underline">
            {a.link}
          </a>
        )}
      </div>

      {aviso && <Aviso tipo="ok">{aviso}</Aviso>}

      <section className="flex flex-col gap-3" aria-labelledby="t-respostas">
        <h2 id="t-respostas" className="text-xl font-semibold">
          Respostas
        </h2>
        <p className="text-base text-tinta/70">
          Notificações nos últimos 14 dias: {envios.enviadas} enviadas, {envios.abertas} abertas.
        </p>
        {entregas.length === 0 && <p className="text-tinta/70">Ainda sem respostas.</p>}
        <ul className="flex flex-col gap-3">
          {entregas.map((e) => (
            <RespostaComComentario key={e.id} entrega={e} tipo={a.tipo} aoSalvar={recarregar} />
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="t-horarios">
        <h2 id="t-horarios" className="text-xl font-semibold">
          Horários das notificações
        </h2>
        {a.lembrete.length === 0 && <p className="text-tinta/70">Nenhum horário. A atividade não envia notificação.</p>}
        <ul className="flex flex-col gap-2">
          {a.lembrete.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-tinta/10 bg-white p-3">
              <span className="text-lg font-medium">{horaCurta(l.hora)}</span>
              <span className="text-base text-tinta/70">{descreverDias(l.dias_semana)}</span>
              <span className="w-full text-base">“{l.mensagem}”</span>
              <button
                type="button"
                onClick={() =>
                  void executar(
                    () => supabase.from('lembrete').update({ ativo: !l.ativo }).eq('id', l.id),
                    l.ativo ? 'Notificação pausada.' : 'Notificação reativada.',
                  )
                }
                className="min-h-11 rounded-lg border-2 border-tema px-3 text-base text-tema"
              >
                {l.ativo ? 'Pausar' : 'Reativar'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void executar(() => supabase.from('lembrete').delete().eq('id', l.id), 'Horário removido.')
                }
                className="min-h-11 px-2 text-base text-red-800 underline"
              >
                Remover
              </button>
              {!l.ativo && <span className="text-base text-tinta/60">(pausada)</span>}
            </li>
          ))}
        </ul>
        {!encerrada && (
          <>
            <EditorLembretes lembretes={novos} onChange={setNovos} />
            {novos.length > 0 && <Botao onClick={() => void salvarNovos()}>Salvar novos horários</Botao>}
          </>
        )}
      </section>

      {!encerrada && (
        <Botao
          variante="secundario"
          onClick={() => {
            if (window.confirm('Encerrar esta atividade? O paciente deixa de vê-la e as notificações param.'))
              void executar(
                () => supabase.from('atividade').update({ status: 'cancelada' }).eq('id', a.id),
                'Atividade encerrada.',
              )
          }}
        >
          Encerrar atividade
        </Botao>
      )}
    </LayoutPsicologa>
  )
}

function RespostaComComentario({
  entrega: e,
  tipo,
  aoSalvar,
}: {
  entrega: Entrega
  tipo: Atividade['tipo']
  aoSalvar: () => void
}) {
  const [comentario, setComentario] = useState(e.comentario_psicologa ?? '')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState(false)
  const mudou = comentario.trim() !== (e.comentario_psicologa ?? '')

  async function salvar() {
    setSalvando(true)
    const { error } = await supabase
      .from('entrega')
      .update({ comentario_psicologa: comentario.trim() || null })
      .eq('id', e.id)
    setSalvando(false)
    setErro(!!error)
    if (!error) aoSalvar()
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl border-2 border-tinta/10 bg-white p-4">
      <span className="text-base text-tinta/70">{dataBr(e.referente_a)}</span>
      {tipo === 'lembrete' && (
        <span className="text-lg font-medium">{e.respostas.feito ? '✓ Fez' : '✗ Não fez'}</span>
      )}
      {e.texto && <p className="whitespace-pre-line">{e.texto}</p>}
      {tipo === 'diario_sono' && <pre className="text-base whitespace-pre-wrap">{JSON.stringify(e.respostas, null, 1)}</pre>}
      <label htmlFor={`comentario-${e.id}`} className="text-base font-medium">
        Seu comentário (o paciente vê)
      </label>
      <textarea
        id={`comentario-${e.id}`}
        rows={2}
        value={comentario}
        onChange={(ev) => setComentario(ev.target.value)}
        className="rounded-xl border-2 border-tinta/30 px-3 py-2 text-lg"
      />
      {erro && <Aviso tipo="erro">Não foi possível salvar o comentário.</Aviso>}
      {mudou && (
        <Botao onClick={() => void salvar()} disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar comentário'}
        </Botao>
      )}
    </li>
  )
}
