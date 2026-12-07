import { Botao, Tela } from '../components/ui'
import { APP_DESCRICAO } from '../config'
import { useSessao } from '../lib/sessao'
import TermoConsentimento from './paciente/TermoConsentimento'

// Área da paciente. O diário do sono entra na próxima etapa.
export default function Inicio() {
  const { perfil, sair } = useSessao()

  if (!perfil?.consentiu) return <TermoConsentimento />

  return (
    <Tela titulo={`Olá, ${perfil.nome?.split(' ')[0] ?? ''}`}>
      <p>{APP_DESCRICAO}</p>
      <p className="text-tinta/70">Em breve, o seu diário do sono aparece aqui.</p>
      <Botao variante="secundario" onClick={() => void sair()}>
        Sair
      </Botao>
    </Tela>
  )
}
