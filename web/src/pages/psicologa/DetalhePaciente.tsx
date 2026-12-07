import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import CompartilharLink from '../../components/CompartilharLink'
import { Aviso, Botao } from '../../components/ui'
import { dataCurta, mascaraCpf, mascaraTelefone } from '../../lib/formatos'
import type { LinkDeAcesso, PacienteDaLista } from '../../lib/pacientes'
import { buscarMeusPacientes, cancelarCadastro, chamarFuncao, rotuloSituacao } from '../../lib/pacientes'
import AtividadesDoPaciente from './AtividadesDoPaciente'
import LayoutPsicologa from './LayoutPsicologa'

type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'erro' }
  | { tipo: 'nao_encontrado' }
  | { tipo: 'pronto'; paciente: PacienteDaLista }

const VOLTAR = { para: '/p', rotulo: 'Pacientes' }

export default function DetalhePaciente() {
  const { id } = useParams()
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' })
  const [tentativa, setTentativa] = useState(0)
  const [gerando, setGerando] = useState(false)
  const [erroLink, setErroLink] = useState<string | null>(null)
  const [acesso, setAcesso] = useState<LinkDeAcesso | null>(null)
  const [cancelando, setCancelando] = useState(false)
  const [erroCancelar, setErroCancelar] = useState<string | null>(null)
  const navegar = useNavigate()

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
      setAcesso(await chamarFuncao<LinkDeAcesso>('reenviar-acesso', { paciente_id: pacienteId }))
    } catch (e) {
      setErroLink(e instanceof Error ? e.message : 'Não foi possível gerar o link.')
    } finally {
      setGerando(false)
    }
  }

  async function cancelar(pacienteId: number, nome: string) {
    const ok = window.confirm(
      `Cancelar o cadastro de ${nome}? O cadastro e as atividades preparadas para ele serão apagados. ` +
        'Você poderá cadastrá-lo de novo depois.',
    )
    if (!ok) return
    setCancelando(true)
    setErroCancelar(null)
    try {
      await cancelarCadastro(pacienteId)
      navegar('/p', { replace: true })
    } catch {
      setErroCancelar('Não foi possível cancelar agora. Confira sua internet e tente de novo.')
      setCancelando(false)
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
      {!p.consentiu && p.status_vinculo === 'convidado' && (
        <p className="rounded-xl bg-amber-50 p-4 text-base">
          O cadastro só fica concluído quando o paciente abrir o link, confirmar os dados e aceitar o termo.
        </p>
      )}
      {!p.consentiu && p.status_vinculo === 'encerrado' && (
        <p className="rounded-xl bg-amber-50 p-4 text-base">
          O paciente disse que não reconhece este cadastro. Confira os dados com ele; se precisar, cancele e
          cadastre de novo.
        </p>
      )}
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl border-2 border-tinta/10 bg-white p-4 sm:grid-cols-[auto_1fr]">
        {dados.map(([rotulo, valor]) => (
          <div key={rotulo} className="contents">
            <dt className="text-base text-tinta/70">{rotulo}</dt>
            <dd className="break-words">{valor}</dd>
          </div>
        ))}
      </dl>

      <AtividadesDoPaciente pacienteId={p.paciente_id} vinculoId={p.vinculo_id} />

      <section className="flex flex-col gap-3" aria-labelledby="titulo-acesso">
        <h2 id="titulo-acesso" className="text-xl font-semibold">
          Link de acesso
        </h2>
        <p className="text-base text-tinta/70">
          Use quando o link anterior expirou ou o paciente esqueceu a senha. Ele abre a tela de criar uma
          nova senha.
        </p>
        <Botao onClick={() => void gerarLink(p.paciente_id)} disabled={gerando}>
          {gerando ? 'Gerando…' : 'Gerar novo link de acesso'}
        </Botao>
        {erroLink && <Aviso tipo="erro">{erroLink}</Aviso>}
        {acesso && <CompartilharLink acesso={acesso} />}
      </section>

      {!p.consentiu && (
        <section className="flex flex-col gap-3" aria-labelledby="titulo-cancelar">
          <h2 id="titulo-cancelar" className="text-xl font-semibold">
            Cancelar cadastro
          </h2>
          <p className="text-base text-tinta/70">
            Para corrigir dados errados ou recomeçar: apaga este cadastro, que ainda não foi confirmado pelo
            paciente.
          </p>
          <Botao variante="secundario" onClick={() => void cancelar(p.paciente_id, p.nome)} disabled={cancelando}>
            {cancelando ? 'Cancelando…' : 'Cancelar cadastro'}
          </Botao>
          {erroCancelar && <Aviso tipo="erro">{erroCancelar}</Aviso>}
        </section>
      )}
    </LayoutPsicologa>
  )
}
