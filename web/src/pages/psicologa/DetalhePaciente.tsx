import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import CompartilharLink from '../../components/CompartilharLink'
import { Aviso, Botao } from '../../components/ui'
import { dataCurta, mascaraCpf, mascaraTelefone } from '../../lib/formatos'
import type { LinkDeAcesso, PacienteDaLista } from '../../lib/pacientes'
import { buscarMeusPacientes, chamarFuncao, rotuloSituacao } from '../../lib/pacientes'
import AtividadesDoPaciente from './AtividadesDoPaciente'
import { Acompanhamento, EditarPaciente } from './GerenciarPaciente'
import LayoutPsicologa from './LayoutPsicologa'

type Estado =
  { tipo: 'carregando' } | { tipo: 'erro' } | { tipo: 'nao_encontrado' } | { tipo: 'pronto'; paciente: PacienteDaLista }

const VOLTAR = { para: '/p', rotulo: 'Pacientes' }

export default function DetalhePaciente() {
  const { id } = useParams()
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' })
  const [tentativa, setTentativa] = useState(0)
  const [gerando, setGerando] = useState(false)
  const [erroLink, setErroLink] = useState<string | null>(null)
  const [acesso, setAcesso] = useState<LinkDeAcesso | null>(null)

  useEffect(() => {
    let cancelado = false
    buscarMeusPacientes()
      .then((lista) => {
        if (cancelado) return
        const paciente = lista.find((p) => String(p.paciente_id) === id)
        setEstado(paciente ? { tipo: 'pronto', paciente } : { tipo: 'nao_encontrado' })
      })
      .catch(() => !cancelado && setEstado({ tipo: 'erro' }))
    return () => {
      cancelado = true
    }
  }, [id, tentativa])

  async function gerarLink(pacienteId: number) {
    setGerando(true)
    setErroLink(null)
    setAcesso(null)
    try {
      setAcesso(
        await chamarFuncao<LinkDeAcesso>('reenviar-acesso', {
          paciente_id: pacienteId,
        }),
      )
    } catch (e) {
      setErroLink(e instanceof Error ? e.message : 'Não foi possível gerar o link.')
    } finally {
      setGerando(false)
    }
  }

  if (estado.tipo === 'carregando') {
    return (
      <LayoutPsicologa titulo="Paciente" voltar={VOLTAR}>
        <p role="status" className="text-tinta/70">
          Carregando…
        </p>
      </LayoutPsicologa>
    )
  }

  if (estado.tipo === 'erro') {
    return (
      <LayoutPsicologa titulo="Paciente" voltar={VOLTAR}>
        <Aviso tipo="erro">Não foi possível carregar este paciente. Confira sua internet.</Aviso>
        <Botao
          variante="secundario"
          onClick={() => {
            setEstado({ tipo: 'carregando' })
            setTentativa((t) => t + 1)
          }}
        >
          Tentar de novo
        </Botao>
      </LayoutPsicologa>
    )
  }

  if (estado.tipo === 'nao_encontrado') {
    return (
      <LayoutPsicologa titulo="Paciente não encontrado" voltar={VOLTAR}>
        <p>Este paciente não está na sua lista.</p>
      </LayoutPsicologa>
    )
  }

  const p = estado.paciente
  const dados: [string, string][] = [
    ['E-mail', p.email ?? '—'],
    ['Telefone', p.telefone ? mascaraTelefone(p.telefone) : '—'],
    ['CPF', p.cpf ? mascaraCpf(p.cpf) : '—'],
    ['Cadastrado em', dataCurta(p.criado_em)],
    ['Situação', rotuloSituacao(p)],
    ['Acesso ao app', p.acesso_ativo ? 'Já criou a senha' : 'Ainda não criou a senha'],
    ['Termo de consentimento', p.consentiu ? 'Aceito' : 'Ainda não aceito'],
    ['Último diário', dataCurta(p.ultimo_diario)],
  ]

  return (
    <LayoutPsicologa titulo={p.nome} voltar={VOLTAR}>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl border-2 border-tinta/10 bg-white p-4 sm:grid-cols-[auto_1fr]">
        {dados.map(([rotulo, valor]) => (
          <div key={rotulo} className="contents">
            <dt className="text-base text-tinta/70">{rotulo}</dt>
            <dd className="break-words">{valor}</dd>
          </div>
        ))}
      </dl>
      <EditarPaciente key={p.nome + (p.telefone ?? '')} paciente={p} aoSalvar={() => setTentativa((t) => t + 1)} />

      <Acompanhamento paciente={p} aoMudar={() => setTentativa((t) => t + 1)} />

      <AtividadesDoPaciente pacienteId={p.paciente_id} vinculoId={p.vinculo_id} />

      {p.status_vinculo !== 'encerrado' && (
        <section className="flex flex-col gap-3" aria-labelledby="titulo-acesso">
          <h2 id="titulo-acesso" className="text-xl font-semibold">
            Link de acesso
          </h2>
          <p className="text-base text-tinta/70">
            Use quando o link anterior expirou ou o paciente esqueceu a senha. Ele abre a tela de criar uma nova senha.
          </p>
          <Botao onClick={() => void gerarLink(p.paciente_id)} disabled={gerando}>
            {gerando ? 'Gerando…' : 'Gerar novo link de acesso'}
          </Botao>
          {erroLink && <Aviso tipo="erro">{erroLink}</Aviso>}
          {acesso && <CompartilharLink acesso={acesso} />}
        </section>
      )}
    </LayoutPsicologa>
  )
}
