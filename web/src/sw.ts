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

// Os handlers de `push` e `notificationclick` entram na Fase 4.
