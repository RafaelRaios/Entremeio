import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { registerSW } from 'virtual:pwa-register'
import App from './App.tsx'
import './index.css'

registerSW({
  immediate: true,
  onRegisteredSW(_url, registro) {
    if (!registro) return
    // O app instalado no celular fica suspenso em segundo plano e quase nunca é
    // aberto do zero. Por isso procuramos versão nova toda vez que ele volta para
    // a tela. Se houver, o app recarrega logo ao voltar, antes de a pessoa
    // começar a digitar (não checamos no meio do uso, para não perder o que foi digitado).
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void registro.update()
    })
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
