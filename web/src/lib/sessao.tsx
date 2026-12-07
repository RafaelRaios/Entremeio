import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import type { Perfil } from './perfil'
import { desativarPush } from './push'
import { supabase } from './supabase'

type EstadoSessao = {
  /** true enquanto ainda não sabemos se há sessão ou qual é o perfil. */
  carregando: boolean
  sessao: Session | null
  perfil: Perfil | null
  erroPerfil: boolean
  recarregarPerfil: () => void
  sair: () => Promise<void>
}

const ContextoSessao = createContext<EstadoSessao | null>(null)

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const navegar = useNavigate()
  const [sessaoPronta, setSessaoPronta] = useState(false)
  const [sessao, setSessao] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [perfilDe, setPerfilDe] = useState<string | null>(null)
  const [erroPerfil, setErroPerfil] = useState(false)
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session)
      setSessaoPronta(true)
    })

    const { data } = supabase.auth.onAuthStateChange((evento, novaSessao) => {
      setSessao(novaSessao)
      setSessaoPronta(true)
      // Link de recuperação aberto em qualquer página: leva para criar a senha.
      if (evento === 'PASSWORD_RECOVERY') navegar('/definir-senha', { replace: true })
    })
    return () => data.subscription.unsubscribe()
  }, [navegar])

  const usuarioId = sessao?.user.id ?? null

  // Busca o perfil fora do callback de auth (chamar o Supabase lá dentro pode travar).
  useEffect(() => {
    if (!usuarioId) return
    let cancelado = false
    void supabase.rpc('meu_perfil').then(({ data, error }) => {
      if (cancelado) return
      if (error || !data) {
        setErroPerfil(true)
        setPerfil(null)
      } else {
        setErroPerfil(false)
        setPerfil(data as Perfil)
      }
      setPerfilDe(usuarioId)
    })
    return () => {
      cancelado = true
    }
  }, [usuarioId, tentativa])

  const recarregarPerfil = useCallback(() => {
    setErroPerfil(false)
    setPerfilDe(null)
    setTentativa((t) => t + 1)
  }, [])

  const sair = useCallback(async () => {
    // Este aparelho deixa de receber os lembretes da conta que saiu.
    await desativarPush().catch(() => undefined)
    await supabase.auth.signOut()
    setPerfil(null)
    setPerfilDe(null)
    navegar('/login', { replace: true })
  }, [navegar])

  const perfilAtual = usuarioId && perfilDe === usuarioId ? perfil : null
  const carregando = !sessaoPronta || (usuarioId !== null && perfilDe !== usuarioId)

  return (
    <ContextoSessao.Provider
      value={{
        carregando,
        sessao,
        perfil: perfilAtual,
        erroPerfil: usuarioId !== null && perfilDe === usuarioId && erroPerfil,
        recarregarPerfil,
        sair,
      }}
    >
      {children}
    </ContextoSessao.Provider>
  )
}

export function useSessao(): EstadoSessao {
  const contexto = useContext(ContextoSessao)
  if (!contexto) throw new Error('useSessao precisa estar dentro de <ProvedorSessao>.')
  return contexto
}
