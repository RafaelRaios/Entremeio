import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Aviso, Botao, Campo, Carregando, Tela } from '../components/ui'
import { destinoDoPerfil } from '../lib/perfil'
import { useSessao } from '../lib/sessao'
import { erroLinkNaUrl, supabase } from '../lib/supabase'

const SENHA_MINIMA = 8

/** Tela onde caem os links de convite e de recuperação de senha. */
export default function DefinirSenha() {
  const { carregando, sessao, perfil } = useSessao()
  const navegar = useNavigate()
  const [senha, setSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  if (carregando) return <Carregando />

  if (!sessao) {
    return (
      <Tela titulo="Link inválido">
        <Aviso tipo="erro">
          {erroLinkNaUrl === 'otp_expired'
            ? 'Este link expirou ou já foi usado.'
            : 'Não conseguimos abrir este link.'}{' '}
          Peça um novo em “Esqueci minha senha” ou fale com sua psicóloga.
        </Aviso>
        <Link
          to="/login"
          className="flex min-h-12 items-center justify-center rounded-xl bg-tema px-4 py-3 text-lg font-medium text-white"
        >
          Ir para o login
        </Link>
      </Tela>
    )
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault()
    setErro(null)
    if (senha.length < SENHA_MINIMA) {
      setErro(`A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`)
      return
    }
    if (senha !== confirmacao) {
      setErro('As duas senhas não são iguais.')
      return
    }
    setEnviando(true)
    const { error } = await supabase.auth.updateUser({ password: senha })
    setEnviando(false)
    if (error) {
      setErro(
        error.code === 'same_password'
          ? 'A nova senha precisa ser diferente da anterior.'
          : error.code === 'weak_password'
            ? 'Essa senha é fraca demais. Tente uma mais longa, misturando letras e números.'
            : 'Não foi possível salvar a senha. Tente de novo.',
      )
      return
    }
    navegar(perfil ? destinoDoPerfil(perfil) : '/', { replace: true })
  }

  return (
    <Tela titulo="Crie sua senha">
      <p>
        Conta: <strong>{sessao.user.email}</strong>
      </p>
      <form onSubmit={salvar} className="flex flex-col gap-4">
        <Campo
          rotulo="Nova senha"
          ajuda={`Pelo menos ${SENHA_MINIMA} caracteres.`}
          type="password"
          autoComplete="new-password"
          minLength={SENHA_MINIMA}
          required
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <Campo
          rotulo="Repita a nova senha"
          type="password"
          autoComplete="new-password"
          minLength={SENHA_MINIMA}
          required
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
        />
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Salvar senha'}
        </Botao>
      </form>
    </Tela>
  )
}
