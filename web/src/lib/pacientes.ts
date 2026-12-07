import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type PacienteDaLista = {
  paciente_id: number
  nome: string
  email: string | null
  telefone: string | null
  cpf: string | null
  criado_em: string
  vinculo_id: number
  status_vinculo: 'convidado' | 'ativo' | 'pausado' | 'encerrado'
  acesso_ativo: boolean
  consentiu: boolean
  ultimo_diario: string | null
}

export type LinkDeAcesso = { link: string; whatsapp: string | null }

export async function buscarMeusPacientes(): Promise<PacienteDaLista[]> {
  const { data, error } = await supabase.rpc('meus_pacientes')
  if (error) throw error
  return (data ?? []) as PacienteDaLista[]
}

/** Chama uma Edge Function e devolve a mensagem de erro dela em linguagem simples. */
export async function chamarFuncao<T>(nome: string, corpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(nome, { body: corpo })
  if (!error) return data as T

  let mensagem = 'Não foi possível concluir agora. Confira sua internet e tente de novo.'
  let status: number | undefined
  if (error instanceof FunctionsHttpError) {
    status = error.context.status
    try {
      const corpoErro = (await error.context.json()) as { erro?: string }
      if (corpoErro.erro) mensagem = corpoErro.erro
    } catch {
      // resposta sem JSON: fica a mensagem genérica
    }
  }
  throw new ErroDeFuncao(mensagem, status)
}

export class ErroDeFuncao extends Error {
  status?: number
  constructor(mensagem: string, status?: number) {
    super(mensagem)
    this.status = status
  }
}

export const ROTULO_STATUS: Record<PacienteDaLista['status_vinculo'], string> = {
  convidado: 'Aguardando o paciente confirmar',
  ativo: 'Em acompanhamento',
  pausado: 'Pausado',
  encerrado: 'Encerrado',
}

/** Situação mostrada à psicóloga (recusado = encerrado sem nunca ter confirmado). */
export function rotuloSituacao(p: PacienteDaLista): string {
  if (p.status_vinculo === 'encerrado' && !p.consentiu) return 'Recusado pelo paciente'
  return ROTULO_STATUS[p.status_vinculo]
}

/** Apaga um cadastro que o paciente ainda não confirmou. */
export async function cancelarCadastro(pacienteId: number): Promise<void> {
  const { error } = await supabase.rpc('cancelar_cadastro', { p_paciente: pacienteId })
  if (error) throw error
}

export type CadastroPendente = {
  paciente_id: number
  psicologa: string
  nome: string
  cpf: string | null
  telefone: string | null
  email: string | null
}

/** Para o paciente: cadastros feitos por psicólogas que esperam a confirmação dele. */
export async function buscarCadastrosPendentes(): Promise<CadastroPendente[]> {
  const { data, error } = await supabase.rpc('meus_cadastros_pendentes')
  if (error) throw error
  return (data ?? []) as CadastroPendente[]
}
