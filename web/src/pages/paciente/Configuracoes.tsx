import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Aviso, Botao, Tela } from '../../components/ui'
import type { EstadoPush } from '../../lib/push'
import { ativarPush, estadoPush } from '../../lib/push'
import { useSessao } from '../../lib/sessao'

/** Notificações (com o passo a passo do iPhone) e sair. */
export default function Configuracoes() {
  const { sessao, sair } = useSessao()
  return (
    <Tela titulo="Configurações">
      <AtivarNotificacoes usuarioId={sessao?.user.id ?? ''} />
      <Botao variante="secundario" onClick={() => void sair()}>
        Sair da conta
      </Botao>
      <Link to="/" className="min-h-12 self-center text-tema underline">
        ← Voltar
      </Link>
    </Tela>
  )
}

export function AtivarNotificacoes({ usuarioId, compacto = false }: { usuarioId: string; compacto?: boolean }) {
  const [estado, setEstado] = useState<EstadoPush | 'carregando'>('carregando')
  const [ativando, setAtivando] = useState(false)
  const [erro, setErro] = useState(false)

  useEffect(() => {
    estadoPush()
      .then(setEstado)
      .catch(() => setEstado('sem_suporte'))
  }, [])

  async function ativar() {
    setAtivando(true)
    setErro(false)
    try {
      setEstado(await ativarPush(usuarioId))
    } catch {
      setErro(true)
    } finally {
      setAtivando(false)
    }
  }

  if (estado === 'carregando') return null
  if (compacto && estado === 'ativado') return null

  return (
    <section className="flex flex-col gap-3 rounded-xl border-2 border-tema/40 bg-white p-4" aria-labelledby="t-notif">
      <h2 id="t-notif" className="text-xl font-semibold">
        Lembretes no celular
      </h2>

      {estado === 'ativado' && <p>✓ Os lembretes estão ativados neste aparelho.</p>}

      {estado === 'desativado' && (
        <>
          <p>Ative para receber os lembretes da sua psicóloga nos horários combinados.</p>
          <Botao onClick={() => void ativar()} disabled={ativando}>
            {ativando ? 'Ativando…' : 'Ativar lembretes'}
          </Botao>
        </>
      )}

      {estado === 'instalar' && (
        <>
          <p>No iPhone, os lembretes só funcionam com o app instalado. É rápido:</p>
          <ol className="flex list-decimal flex-col gap-2 pl-6">
            <li>Abra este site no <strong>Safari</strong>.</li>
            <li>
              Toque no botão <strong>Compartilhar</strong> (o quadrado com a seta para cima).
            </li>
            <li>
              Escolha <strong>Adicionar à Tela de Início</strong> e confirme.
            </li>
            <li>
              Feche o Safari e <strong>abra o app pelo ícone</strong> na tela de início.
            </li>
            <li>Entre na sua conta e toque em “Ativar lembretes”.</li>
          </ol>
          <p className="text-base text-tinta/70">Precisa do iOS 16.4 ou mais recente.</p>
        </>
      )}

      {estado === 'bloqueado' && (
        <p>
          As notificações foram bloqueadas neste aparelho. Para liberar, vá em <strong>Ajustes</strong> →{' '}
          <strong>Notificações</strong>, encontre este app e permita.
        </p>
      )}

      {estado === 'sem_suporte' && (
        <p>Este navegador não recebe notificações. No Android, use o Chrome; no iPhone, instale o app pelo Safari.</p>
      )}

      {estado === 'sem_configuracao' && <p>Os lembretes ainda não foram configurados no app. Avise sua psicóloga.</p>}

      {erro && <Aviso tipo="erro">Não foi possível ativar. Confira sua internet e tente de novo.</Aviso>}
    </section>
  )
}
