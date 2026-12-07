import { useState } from 'react'
import type { LinkDeAcesso } from '../lib/pacientes'
import { Aviso, Botao } from './ui'

/** Botões para enviar o link de acesso ao paciente (WhatsApp ou copiar). */
export default function CompartilharLink({ acesso }: { acesso: LinkDeAcesso }) {
  const [copiado, setCopiado] = useState<'ok' | 'erro' | null>(null)

  async function copiar() {
    try {
      await navigator.clipboard.writeText(acesso.link)
      setCopiado('ok')
    } catch {
      setCopiado('erro')
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {acesso.whatsapp && (
        <a
          href={acesso.whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-12 items-center justify-center rounded-xl bg-[#1f7a4d] px-4 py-3 text-lg font-medium text-white hover:bg-[#17603c]"
        >
          Enviar pelo WhatsApp
        </a>
      )}
      <Botao variante="secundario" onClick={() => void copiar()}>
        Copiar link
      </Botao>
      {copiado === 'ok' && <Aviso tipo="ok">Link copiado. Cole na conversa com o paciente.</Aviso>}
      {copiado === 'erro' && (
        <Aviso tipo="erro">
          Não foi possível copiar automaticamente. Selecione e copie o link abaixo:
          <span className="mt-2 block break-all text-base">{acesso.link}</span>
        </Aviso>
      )}
      <p className="text-base text-tinta/70">
        O link vale por pouco tempo (cerca de 1 hora) e só pode ser usado uma vez. Se expirar, gere outro na
        página do paciente.
      </p>
    </div>
  )
}
