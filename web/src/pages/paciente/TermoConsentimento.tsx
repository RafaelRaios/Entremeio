import { useState } from 'react'
import { Aviso, Botao, Tela } from '../../components/ui'
import { useSessao } from '../../lib/sessao'
import { supabase } from '../../lib/supabase'
import { TERMO_ACEITE, TERMO_PARAGRAFOS, TERMO_TITULO } from '../../textos/termoConsentimento'

export default function TermoConsentimento() {
  const { recarregarPerfil, sair } = useSessao()
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState(false)

  async function aceitar() {
    setEnviando(true)
    setErro(false)
    const { error } = await supabase.rpc('registrar_consentimento')
    setEnviando(false)
    if (error) {
      setErro(true)
      return
    }
    recarregarPerfil()
  }

  return (
    <Tela titulo={TERMO_TITULO}>
      <div className="flex flex-col gap-4">
        {TERMO_PARAGRAFOS.map((paragrafo) => (
          <p key={paragrafo}>{paragrafo}</p>
        ))}
      </div>
      {erro && <Aviso tipo="erro">Não foi possível registrar agora. Confira sua internet e tente de novo.</Aviso>}
      <Botao onClick={() => void aceitar()} disabled={enviando}>
        {enviando ? 'Registrando…' : TERMO_ACEITE}
      </Botao>
      <Botao variante="secundario" onClick={() => void sair()}>
        Agora não (sair)
      </Botao>
    </Tela>
  )
}
