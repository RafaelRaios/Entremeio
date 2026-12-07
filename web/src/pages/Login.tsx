import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { Aviso, Botao, Campo, Carregando, Tela } from '../components/ui'
import { destinoDoPerfil } from '../lib/perfil'
import { useSessao } from '../lib/sessao'
import { supabase } from '../lib/supabase'

type Modo = 'entrar' | 'esqueci'

const TEXTOS = {
  paciente: {
    titulo: 'Entrar como paciente',
    ajuda:
      'Primeiro acesso? Abra o link que sua psicóloga enviou pelo WhatsApp para criar sua senha.',
  },
  psicologa: {
    titulo: 'Entrar como psicóloga',
    ajuda: 'Primeiro acesso? Toque em “Esqueci minha senha” para criar a sua.',
  },
} as const

// O login é o mesmo para as duas; depois de entrar, cada conta vai para a sua área.
export default function Login({ como }: { como: 'paciente' | 'psicologa' }) {
  const textos = TEXTOS[como]
  const { carregando, sessao, perfil } = useSessao()
  const [modo, setModo] = useState<Modo>('entrar')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [mensagem, setMensagem] = useState<string | null>(null)

  if (carregando) return <Carregando />
  if (sessao && perfil) return <Navigate to={destinoDoPerfil(perfil)} replace />

  async function entrar(evento: FormEvent) {
    evento.preventDefault()
    setErro(null)
    setEnviando(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
    setEnviando(false)
    if (error) {
      setErro(
        error.code === 'invalid_credentials'
          ? 'E-mail ou senha incorretos.'
          : 'Não foi possível entrar agora. Confira sua internet e tente de novo.',
      )
    }
    // Com sucesso, o ProvedorSessao carrega o perfil e esta tela redireciona.
  }

  async function enviarLink(evento: FormEvent) {
    evento.preventDefault()
    setErro(null)
    setMensagem(null)
    setEnviando(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/definir-senha`,
    })
    setEnviando(false)
    if (error) {
      setErro(
        error.status === 429
          ? 'Muitos pedidos seguidos. Espere alguns minutos e tente de novo.'
          : 'Não foi possível enviar agora. Confira sua internet e tente de novo.',
      )
      return
    }
    // Mesma mensagem exista ou não a conta, para não revelar quem está cadastrado.
    setMensagem(
      'Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. Confira também a caixa de spam.',
    )
  }

  function trocarModo(novo: Modo) {
    setModo(novo)
    setErro(null)
    setMensagem(null)
  }

  if (modo === 'esqueci') {
    return (
      <Tela titulo="Esqueci minha senha">
        <p>Informe seu e-mail. Vamos enviar um link para você criar uma nova senha.</p>
        <form onSubmit={enviarLink} className="flex flex-col gap-4">
          <Campo
            rotulo="E-mail"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          {mensagem && <Aviso tipo="ok">{mensagem}</Aviso>}
          <Botao type="submit" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar link'}
          </Botao>
        </form>
        <Botao variante="secundario" onClick={() => trocarModo('entrar')}>
          Voltar para entrar
        </Botao>
      </Tela>
    )
  }

  return (
    <Tela titulo={textos.titulo}>
      <p className="text-base text-tinta/70">{textos.ajuda}</p>
      <form onSubmit={entrar} className="flex flex-col gap-4">
        <Campo
          rotulo="E-mail"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Campo
          rotulo="Senha"
          type="password"
          autoComplete="current-password"
          required
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao type="submit" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </Botao>
      </form>
      <button
        type="button"
        onClick={() => trocarModo('esqueci')}
        className="min-h-12 self-center text-tema underline"
      >
        Esqueci minha senha
      </button>
      <Link to="/login" className="min-h-12 self-center text-base text-tinta/70 underline">
        ← Voltar
      </Link>
    </Tela>
  )
}
