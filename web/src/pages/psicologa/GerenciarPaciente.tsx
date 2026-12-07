import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Aviso, Botao, Campo } from '../../components/ui'
import { mascaraTelefone, soDigitos } from '../../lib/formatos'
import type { NovaSituacao, PacienteDaLista } from '../../lib/pacientes'
import { alterarSituacao, atualizarPaciente, excluirPaciente } from '../../lib/pacientes'

const ERRO_REDE = 'Não foi possível concluir agora. Confira sua internet e tente de novo.'

/** Formulário para corrigir nome e telefone do paciente. */
export function EditarPaciente({ paciente, aoSalvar }: { paciente: PacienteDaLista; aoSalvar: () => void }) {
  const [aberto, setAberto] = useState(false)
  const [nome, setNome] = useState(paciente.nome)
  const [telefone, setTelefone] = useState(mascaraTelefone(paciente.telefone ?? ''))
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  if (!aberto) {
    return (
      <Botao variante="secundario" onClick={() => setAberto(true)}>
        Editar dados
      </Botao>
    )
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault()
    const fone = soDigitos(telefone)
    if (nome.trim().length < 2) return setErro('Informe o nome.')
    if (fone.length < 10 || fone.length > 11) return setErro('Telefone inválido (use DDD).')
    setSalvando(true)
    setErro(null)
    try {
      await atualizarPaciente(paciente.paciente_id, {
        nome: nome.trim(),
        telefone: fone,
      })
      setAberto(false)
      aoSalvar()
    } catch {
      setErro(ERRO_REDE)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form onSubmit={salvar} className="flex flex-col gap-4 rounded-xl border-2 border-tinta/10 bg-white p-4">
      <Campo
        rotulo="Nome completo"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        required
        autoComplete="off"
      />
      <Campo
        rotulo="Telefone (WhatsApp) com DDD"
        value={telefone}
        onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
        inputMode="tel"
        required
      />
      <p className="text-base text-tinta/70">
        O e-mail e o CPF não mudam: o e-mail é o login do paciente. Se estiverem errados e ele ainda não confirmou,
        exclua o cadastro e cadastre de novo.
      </p>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao type="submit" disabled={salvando}>
        {salvando ? 'Salvando…' : 'Salvar'}
      </Botao>
      <Botao type="button" variante="secundario" onClick={() => setAberto(false)} disabled={salvando}>
        Cancelar
      </Botao>
    </form>
  )
}

type Acao = {
  rotulo: string
  status: NovaSituacao
  confirmar?: string
  principal?: boolean
}

/** Pausar, retomar, encerrar e excluir: só sobre o cadastro desta psicóloga. */
export function Acompanhamento({ paciente, aoMudar }: { paciente: PacienteDaLista; aoMudar: () => void }) {
  const navegar = useNavigate()
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const p = paciente
  const primeiroNome = p.nome.split(' ')[0]

  const acoes: Acao[] = []
  if (p.status_vinculo === 'ativo') {
    acoes.push({ rotulo: 'Pausar lembretes', status: 'pausado' })
  }
  if (p.status_vinculo === 'pausado') {
    acoes.push({
      rotulo: 'Retomar lembretes',
      status: 'ativo',
      principal: true,
    })
  }
  if (p.status_vinculo === 'ativo' || p.status_vinculo === 'pausado') {
    acoes.push({
      rotulo: 'Encerrar acompanhamento',
      status: 'encerrado',
      confirmar:
        `Encerrar o acompanhamento de ${primeiroNome}? Os lembretes param e ${primeiroNome} deixa de ver as ` +
        'atividades. Os registros continuam guardados e você pode retomar depois.',
    })
  }
  if (p.status_vinculo === 'encerrado' && p.consentiu) {
    acoes.push({
      rotulo: 'Retomar acompanhamento',
      status: 'ativo',
      principal: true,
    })
  }

  const podeExcluir = !p.consentiu || p.status_vinculo === 'encerrado'

  async function mudar(acao: Acao) {
    if (acao.confirmar && !window.confirm(acao.confirmar)) return
    setOcupado(true)
    setErro(null)
    try {
      await alterarSituacao(p.paciente_id, acao.status)
      aoMudar()
    } catch {
      setErro(ERRO_REDE)
    } finally {
      setOcupado(false)
    }
  }

  async function excluir() {
    const texto = p.consentiu
      ? `Excluir os dados de ${p.nome}? Apaga o cadastro, as atividades e todos os registros dele com você. ` +
        'Não dá para desfazer. A conta dele no app e o acompanhamento com outras psicólogas não são afetados.'
      : `Excluir o cadastro de ${p.nome}? Ele ainda não confirmou. Você poderá cadastrá-lo de novo depois.`
    if (!window.confirm(texto)) return
    setOcupado(true)
    setErro(null)
    try {
      await excluirPaciente(p.paciente_id)
      navegar('/p', { replace: true })
    } catch {
      setErro(ERRO_REDE)
      setOcupado(false)
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="titulo-acompanhamento">
      <h2 id="titulo-acompanhamento" className="text-xl font-semibold">
        Acompanhamento
      </h2>

      {p.status_vinculo === 'convidado' && (
        <p className="rounded-xl bg-amber-50 p-4 text-base">
          O cadastro só fica concluído quando o paciente abrir o link, confirmar os dados e aceitar o termo.
        </p>
      )}
      {p.status_vinculo === 'pausado' && (
        <p className="rounded-xl bg-amber-50 p-4 text-base">
          Lembretes pausados: {primeiroNome} não recebe notificações, mas ainda vê e responde as atividades.
        </p>
      )}
      {p.status_vinculo === 'encerrado' && p.consentiu && (
        <p className="rounded-xl bg-amber-50 p-4 text-base">
          Acompanhamento encerrado: {primeiroNome} não vê mais as atividades nem recebe lembretes. Os registros
          continuam guardados.
        </p>
      )}
      {p.status_vinculo === 'encerrado' && !p.consentiu && (
        <p className="rounded-xl bg-amber-50 p-4 text-base">
          O paciente disse que não reconhece este cadastro. Confira os dados com ele; se precisar, exclua e cadastre de
          novo.
        </p>
      )}

      {acoes.map((acao) => (
        <Botao
          key={acao.rotulo}
          variante={acao.principal ? 'principal' : 'secundario'}
          onClick={() => void mudar(acao)}
          disabled={ocupado}
        >
          {acao.rotulo}
        </Botao>
      ))}

      {podeExcluir && (
        <Botao
          variante="secundario"
          className="border-red-700 text-red-800 hover:bg-red-50"
          onClick={() => void excluir()}
          disabled={ocupado}
        >
          {p.consentiu ? 'Excluir dados do paciente' : 'Excluir cadastro'}
        </Botao>
      )}
      {p.consentiu && p.status_vinculo !== 'encerrado' && (
        <p className="text-base text-tinta/70">
          Para excluir os dados (por exemplo, se o paciente pedir), encerre o acompanhamento antes.
        </p>
      )}

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </section>
  )
}
