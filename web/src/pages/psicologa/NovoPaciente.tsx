import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import CompartilharLink from '../../components/CompartilharLink'
import { Aviso, Botao, Campo } from '../../components/ui'
import { cpfValido, emailValido, mascaraCpf, mascaraTelefone, soDigitos } from '../../lib/formatos'
import type { LinkDeAcesso } from '../../lib/pacientes'
import { chamarFuncao, ErroDeFuncao } from '../../lib/pacientes'
import LayoutPsicologa from './LayoutPsicologa'

type RespostaConvite = LinkDeAcesso & { paciente_id: number }

export default function NovoPaciente() {
  const [nome, setNome] = useState('')
  const [cpf, setCpf] = useState('')
  const [telefone, setTelefone] = useState('')
  const [email, setEmail] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [resultado, setResultado] = useState<{ nome: string; resposta: RespostaConvite } | null>(null)

  function validar(): string | null {
    if (nome.trim().length < 2) return 'Informe o nome do paciente.'
    if (!cpfValido(cpf)) return 'O CPF não é válido. Confira os números.'
    const fone = soDigitos(telefone)
    if (fone.length < 10) return 'Informe o telefone com DDD.'
    if (!emailValido(email)) return 'O e-mail não é válido.'
    return null
  }

  async function cadastrar(evento: FormEvent) {
    evento.preventDefault()
    const problema = validar()
    setErro(problema)
    if (problema) return

    setEnviando(true)
    try {
      const resposta = await chamarFuncao<RespostaConvite>('convidar-paciente', {
        nome: nome.trim(),
        cpf: soDigitos(cpf),
        telefone: soDigitos(telefone),
        email: email.trim(),
      })
      setResultado({ nome: nome.trim(), resposta })
    } catch (e) {
      setErro(
        e instanceof ErroDeFuncao && e.status === 409
          ? 'Você já cadastrou um paciente com este CPF ou e-mail. Procure-o na sua lista.'
          : e instanceof Error
            ? e.message
            : 'Não foi possível cadastrar agora.',
      )
    } finally {
      setEnviando(false)
    }
  }

  if (resultado) {
    return (
      <LayoutPsicologa titulo="Paciente cadastrado" voltar={{ para: '/p', rotulo: 'Pacientes' }}>
        <p>
          Agora envie o link de acesso para <strong>{resultado.nome}</strong>. Com ele, o paciente cria a
          própria senha.
        </p>
        <CompartilharLink acesso={resultado.resposta} />
        <Link
          to={`/p/pacientes/${resultado.resposta.paciente_id}`}
          className="text-center text-tema underline"
        >
          Ver página do paciente
        </Link>
      </LayoutPsicologa>
    )
  }

  return (
    <LayoutPsicologa titulo="Cadastrar paciente" voltar={{ para: '/p', rotulo: 'Pacientes' }}>
      <form onSubmit={cadastrar} className="flex flex-col gap-4" noValidate>
        <Campo
          rotulo="Nome completo"
          autoComplete="off"
          required
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
        <Campo
          rotulo="CPF"
          inputMode="numeric"
          autoComplete="off"
          placeholder="000.000.000-00"
          required
          value={cpf}
          onChange={(e) => setCpf(mascaraCpf(e.target.value))}
        />
        <Campo
          rotulo="Telefone (WhatsApp) com DDD"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="(00) 00000-0000"
          required
          value={telefone}
          onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
        />
        <Campo
          rotulo="E-mail"
          ajuda="O paciente usa este e-mail para entrar no app."
          type="email"
          inputMode="email"
          autoComplete="off"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao type="submit" disabled={enviando}>
          {enviando ? 'Cadastrando…' : 'Cadastrar e gerar link'}
        </Botao>
      </form>
    </LayoutPsicologa>
  )
}
