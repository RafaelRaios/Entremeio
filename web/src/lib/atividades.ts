import { supabase } from './supabase'

export type TipoAtividade = 'lembrete' | 'texto' | 'diario_sono'
export type Recorrencia = 'unica' | 'diaria' | 'semanal'
export type StatusAtividade = 'pendente' | 'em_andamento' | 'entregue' | 'revisada' | 'cancelada'

export type Lembrete = {
  id: number
  hora: string // "21:00:00"
  mensagem: string
  dias_semana: number[]
  ativo: boolean
}

export type Atividade = {
  id: number
  vinculo_id: number
  tipo: TipoAtividade
  titulo: string
  instrucoes: string | null
  link: string | null
  recorrencia: Recorrencia | null
  status: StatusAtividade
  criado_em: string
  lembrete: Lembrete[]
}

export type Entrega = {
  id: number
  atividade_id: number
  referente_a: string // "2026-12-07"
  enviado_em: string
  texto: string | null
  respostas: { feito?: boolean } & Record<string, unknown>
  lida_em: string | null
  comentario_psicologa: string | null
}

export type NovoLembrete = { hora: string; mensagem: string; dias_semana: number[] }

const COLUNAS_ATIVIDADE =
  'id, vinculo_id, tipo, titulo, instrucoes, link, recorrencia, status, criado_em, lembrete ( id, hora, mensagem, dias_semana, ativo )'
const COLUNAS_ENTREGA = 'id, atividade_id, referente_a, enviado_em, texto, respostas, lida_em, comentario_psicologa'

export const ROTULO_TIPO: Record<TipoAtividade, string> = {
  lembrete: 'Lembrete (marcar se fez)',
  texto: 'Escrita',
  diario_sono: 'Diário do sono',
}

export const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const
export const TODOS_OS_DIAS = [0, 1, 2, 3, 4, 5, 6]

export const SUGESTOES_LEMBRETE: NovoLembrete[] = [
  { hora: '21:00', mensagem: 'Hora de diminuir as luzes e deixar as telas de lado.', dias_semana: TODOS_OS_DIAS },
  { hora: '22:30', mensagem: 'Hora de ir para a cama.', dias_semana: TODOS_OS_DIAS },
  { hora: '07:30', mensagem: 'Bom dia! Registre como foi sua noite.', dias_semana: TODOS_OS_DIAS },
]

/** "21:00:00" -> "21:00" */
export const horaCurta = (hora: string) => hora.slice(0, 5)

export function descreverDias(dias: number[]): string {
  const d = [...dias].sort()
  if (d.length === 7) return 'todo dia'
  if (d.join() === '1,2,3,4,5') return 'seg a sex'
  if (d.join() === '0,6') return 'fim de semana'
  return d.map((i) => DIAS[i]).join(', ')
}

/** Data de hoje no aparelho, no formato do banco (AAAA-MM-DD). */
export function hojeLocal(): string {
  return new Date().toLocaleDateString('sv-SE')
}

export function dataBr(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

/** Ordena os lembretes por horário. */
function ordenar(atividades: Atividade[]): Atividade[] {
  return atividades.map((a) => ({ ...a, lembrete: [...(a.lembrete ?? [])].sort((x, y) => x.hora.localeCompare(y.hora)) }))
}

/** Atividades visíveis para quem está logado (RLS filtra). Opcionalmente de um vínculo. */
export async function buscarAtividades(vinculoId?: number): Promise<Atividade[]> {
  let q = supabase.from('atividade').select(COLUNAS_ATIVIDADE).order('criado_em', { ascending: false })
  if (vinculoId) q = q.eq('vinculo_id', vinculoId)
  const { data, error } = await q
  if (error) throw error
  return ordenar((data ?? []) as unknown as Atividade[])
}

export async function buscarAtividade(id: number): Promise<Atividade | null> {
  const { data, error } = await supabase.from('atividade').select(COLUNAS_ATIVIDADE).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? ordenar([data as unknown as Atividade])[0] : null
}

export async function buscarEntregas(atividadeIds: number[], limite = 60): Promise<Entrega[]> {
  if (atividadeIds.length === 0) return []
  const { data, error } = await supabase
    .from('entrega')
    .select(COLUNAS_ENTREGA)
    .in('atividade_id', atividadeIds)
    .order('referente_a', { ascending: false })
    .limit(limite)
  if (error) throw error
  return (data ?? []) as Entrega[]
}

export async function criarAtividade(dados: {
  vinculoId: number
  tipo: TipoAtividade
  titulo: string
  instrucoes: string
  link: string
  recorrencia: 'unica' | 'diaria'
  lembretes: NovoLembrete[]
}): Promise<number> {
  const { data, error } = await supabase.rpc('criar_atividade', {
    p_vinculo: dados.vinculoId,
    p_tipo: dados.tipo,
    p_titulo: dados.titulo,
    p_instrucoes: dados.instrucoes,
    p_link: dados.link,
    p_recorrencia: dados.recorrencia,
    p_lembretes: dados.lembretes,
  })
  if (error) throw error
  return data as number
}

/** Resposta da paciente. Erros do banco viram mensagens simples. */
export async function enviarResposta(atividadeId: number, resposta: { feito?: boolean; texto?: string }) {
  const { error } = await supabase.from('entrega').insert({
    atividade_id: atividadeId,
    respostas: resposta.feito === undefined ? {} : { feito: resposta.feito },
    texto: resposta.texto ?? null,
  })
  if (!error) return
  if (error.code === '23505')
    throw new Error(
      error.message.includes('respondida') ? 'Esta atividade já foi respondida.' : 'Você já respondeu esta atividade hoje.',
    )
  if (error.code === '23514' || error.code === 'P0001') throw new Error(error.message)
  throw new Error('Não foi possível enviar agora. Confira sua internet e tente de novo.')
}
