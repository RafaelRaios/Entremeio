import { Botao, Tela } from '../components/ui'
import { APP_DESCRICAO } from '../config'
import { useSessao } from '../lib/sessao'

// Área da paciente. O termo de consentimento e o diário do sono entram nas próximas etapas.
export default function Inicio() {
  const { perfil, sair } = useSessao()
  return (
    <Tela titulo={`Olá, ${perfil?.nome?.split(' ')[0] ?? ''}`}>
      <p>{APP_DESCRICAO}</p>
      <Botao variante="secundario" onClick={() => void sair()}>
        Sair
      </Botao>
    </Tela>
  )
}
