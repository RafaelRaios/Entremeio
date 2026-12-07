/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope

// Versão nova assume assim que é baixada, sem esperar o app ser fechado de vez
// (no iPhone o app instalado quase nunca é fechado, só suspenso). A página
// recarrega sozinha quando isso acontece (registerType: 'autoUpdate').
void self.skipWaiting()
clientsClaim()

// Só arquivos estáticos do app (HTML/JS/CSS/ícones). Nenhum dado clínico é cacheado.
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// Qualquer rota do app (/login, /p, /p/pacientes/3...) abre o index.html guardado,
// então o app abre mesmo sem internet e sempre na mesma versão dos arquivos.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')))

// ---------------------------------------------------------------------
// Notificações push (lembretes da psicóloga)
// Payload enviado pela Edge Function enviar-lembretes: { title, body, url, envio_id }
// ---------------------------------------------------------------------
type Lembrete = { title?: string; body?: string; url?: string; envio_id?: number }

self.addEventListener('push', (event) => {
  let dados: Lembrete = {}
  try {
    dados = event.data?.json() ?? {}
  } catch {
    dados = { body: event.data?.text() }
  }
  event.waitUntil(
    self.registration.showNotification(dados.title ?? 'Lembrete', {
      body: dados.body ?? '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: dados.envio_id ? `envio-${dados.envio_id}` : undefined,
      data: { url: dados.url ?? '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destino = new URL((event.notification.data as { url?: string })?.url ?? '/', self.location.origin)
  // Só abre páginas do próprio app.
  const url = destino.origin === self.location.origin ? destino.href : self.location.origin

  event.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const aberta = janelas.find((j) => new URL(j.url).origin === self.location.origin)
      if (aberta) {
        await aberta.focus()
        await aberta.navigate(url)
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})
