import type { EmailOtpType } from '@supabase/supabase-js'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Aviso, Botao, Tela } from '../components/ui'
import { supabase } from '../lib/supabase'

const TIPOS: EmailOtpType[] = ['invite', 'magiclink', 'recovery']

/**
 * Onde caem os links de acesso enviados pela psicóloga (WhatsApp).
 * O token só é usado quando a pessoa toca em "Continuar": assim a prévia do
 * WhatsApp ou um antivírus, que abrem o link sozinhos, não o gastam.
 */
export default function Entrar() {
  const [params] = useSearchParams()
  const navegar = useNavigate()
  const token = params.get('token') ?? ''
  const tipoParam = params.get('tipo') ?? ''
  const tipo = TIPOS.find((t) => t === tipoParam)
  const [enviando, setEnviando] = useState(false)
  const [falhou, setFalhou] = useState(false)

  if (!token || !tipo || falhou) {
    return (
      <Tela titulo="Link inválido">
        <Aviso tipo="erro">
          Este link expirou ou já foi usado. Peça um novo à sua psicóloga, ou use “Esqueci minha senha”
          no login.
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

  async function continuar() {
    if (!tipo) return
    setEnviando(true)
    const { error } = await supabase.auth.verifyOtp({ token_hash: token, type: tipo })
    setEnviando(false)
    if (error) {
      setFalhou(true)
      return
    }
    // Convite e recuperação: a pessoa cria a senha. Link mágico: já entra.
    navegar(tipo === 'magiclink' ? '/' : '/definir-senha', { replace: true })
  }

  return (
    <Tela titulo="Boas-vindas!">
      <p>Sua psicóloga criou um acesso para você. Toque em continuar para criar sua senha e entrar.</p>
      <Botao onClick={() => void continuar()} disabled={enviando}>
        {enviando ? 'Abrindo…' : 'Continuar'}
      </Botao>
      <p className="text-sm text-slate-600">Este link é pessoal: não o repasse para outras pessoas.</p>
    </Tela>
  )
}
