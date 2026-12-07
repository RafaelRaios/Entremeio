import { useEffect, useState } from 'react'
import { Aviso, Botao, Tela } from '../../components/ui'
import { mascaraCpf, mascaraTelefone } from '../../lib/formatos'
import type { CadastroPendente } from '../../lib/pacientes'
import { buscarCadastrosPendentes } from '../../lib/pacientes'
import { useSessao } from '../../lib/sessao'
import { supabase } from '../../lib/supabase'
import {
  CONFIRMACAO_ERRADO,
  CONFIRMACAO_INTRO,
  RECUSAR,
  TERMO_ACEITE,
  TERMO_PARAGRAFOS,
  TERMO_TITULO,
} from '../../textos/termoConsentimento'

/** CPF com o meio escondido: 132.***.***-50 (a tela pode estar à vista de outras pessoas). */
function cpfParcial(cpf: string): string {
  const m = mascaraCpf(cpf)
  return m.length === 14 ? `${m.slice(0, 4)}***.***${m.slice(11)}` : m
}

/**
 * Primeiro acesso do paciente: confirma os dados do cadastro feito pela
 * psicóloga e aceita o termo. Só depois disso o cadastro fica concluído.
 */
export default function TermoConsentimento() {
  const { recarregarPerfil, sair } = useSessao()
  const [pendentes, setPendentes] = useState<CadastroPendente[] | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState(false)

  useEffect(() => {
    let cancelado = false
    buscarCadastrosPendentes()
      .then((lista) => !cancelado && setPendentes(lista))
      .catch(() => !cancelado && setPendentes([]))
    return () => {
      cancelado = true
    }
  }, [])

  async function aceitar() {
    setEnviando(true)
    setErro(false)
    const { error } = await supabase.rpc('registrar_consentimento')
    setEnviando(false)
    if (error) {
      setErro(true)
      return
    }
    recarregarPerfil()
  }

  async function recusar() {
    const ok = window.confirm(
      'Tem certeza? Avisaremos sua psicóloga que você não reconhece este cadastro, e você sairá do app.',
    )
    if (!ok) return
    setEnviando(true)
    setErro(false)
    const { error } = await supabase.rpc('recusar_cadastro')
    setEnviando(false)
    if (error) {
      setErro(true)
      return
    }
    await sair()
  }

  return (
    <Tela titulo={TERMO_TITULO}>
      {pendentes?.map((c) => (
        <section key={c.paciente_id} className="flex flex-col gap-3 rounded-xl border-2 border-tinta/10 bg-white p-4">
          <p>{CONFIRMACAO_INTRO(c.psicologa)}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className="text-tinta/70">Nome</dt>
            <dd className="break-words">{c.nome}</dd>
            <dt className="text-tinta/70">CPF</dt>
            <dd>{c.cpf ? cpfParcial(c.cpf) : '—'}</dd>
            <dt className="text-tinta/70">Telefone</dt>
            <dd>{c.telefone ? mascaraTelefone(c.telefone) : '—'}</dd>
            <dt className="text-tinta/70">E-mail</dt>
            <dd className="break-words">{c.email ?? '—'}</dd>
          </dl>
          <p className="text-base text-tinta/70">{CONFIRMACAO_ERRADO}</p>
        </section>
      ))}

      <div className="flex flex-col gap-4">
        {TERMO_PARAGRAFOS.map((paragrafo) => (
          <p key={paragrafo}>{paragrafo}</p>
        ))}
      </div>
      {erro && <Aviso tipo="erro">Não foi possível registrar agora. Confira sua internet e tente de novo.</Aviso>}
      <Botao onClick={() => void aceitar()} disabled={enviando || pendentes === null}>
        {enviando ? 'Registrando…' : TERMO_ACEITE}
      </Botao>
      <Botao variante="secundario" onClick={() => void sair()} disabled={enviando}>
        Agora não (sair)
      </Botao>
      {pendentes !== null && pendentes.length > 0 && (
        <button
          type="button"
          onClick={() => void recusar()}
          disabled={enviando}
          className="min-h-12 text-base text-tinta/70 underline"
        >
          {RECUSAR}
        </button>
      )}
    </Tela>
  )
}
