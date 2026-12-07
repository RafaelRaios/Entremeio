// Notificações push no navegador da paciente.
// No iPhone só funcionam com o app instalado na tela de início (iOS 16.4+).

import { supabase } from './supabase'

const CHAVE_VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

export type EstadoPush =
  | 'sem_suporte' // navegador não tem push
  | 'instalar' // iPhone/iPad fora do app instalado: precisa adicionar à tela de início
  | 'sem_configuracao' // site publicado sem a chave VAPID
  | 'bloqueado' // a pessoa negou a permissão
  | 'desativado' // pode ativar
  | 'ativado'

export function ehIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function appInstalado(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export async function estadoPush(): Promise<EstadoPush> {
  if (ehIos() && !appInstalado()) return 'instalar'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'sem_suporte'
  if (!CHAVE_VAPID) return 'sem_configuracao'
  if (Notification.permission === 'denied') return 'bloqueado'
  const registro = await navigator.serviceWorker.ready
  const inscricao = await registro.pushManager.getSubscription()
  return inscricao && Notification.permission === 'granted' ? 'ativado' : 'desativado'
}

function chaveParaBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const preenchido = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const binario = atob(preenchido)
  const bytes = new Uint8Array(new ArrayBuffer(binario.length))
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
  return bytes
}

/**
 * Pede permissão e inscreve este aparelho. TEM que ser chamada a partir de um toque
 * (o iPhone recusa pedidos de permissão que não vêm de um gesto da pessoa).
 */
export async function ativarPush(usuarioId: string): Promise<EstadoPush> {
  const permissao = await Notification.requestPermission()
  if (permissao !== 'granted') return permissao === 'denied' ? 'bloqueado' : 'desativado'

  const registro = await navigator.serviceWorker.ready
  const inscricao =
    (await registro.pushManager.getSubscription()) ??
    (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(CHAVE_VAPID!) }))

  const json = inscricao.toJSON()
  const { error } = await supabase.from('inscricao_push').upsert(
    { usuario_id: usuarioId, endpoint: inscricao.endpoint, p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
    { onConflict: 'endpoint' },
  )
  if (error) throw error
  return 'ativado'
}

/** Remove a inscrição deste aparelho (ao sair da conta, por exemplo). */
export async function desativarPush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const registro = await navigator.serviceWorker.getRegistration()
  const inscricao = await registro?.pushManager.getSubscription()
  if (!inscricao) return
  await supabase.from('inscricao_push').delete().eq('endpoint', inscricao.endpoint)
  await inscricao.unsubscribe()
}
