import { Botao, Tela } from '../components/ui'
import { useSessao } from '../lib/sessao'

export default function SemAcesso() {
  const { sessao, sair } = useSessao()
  return (
    <Tela titulo="Conta sem acesso">
      <p>
        A conta <strong>{sessao?.user.email}</strong> ainda não está ligada a nenhuma psicóloga ou
        paciente. Se você acha que isso é um erro, fale com sua psicóloga.
      </p>
      <Botao onClick={() => void sair()}>Sair</Botao>
    </Tela>
  )
}
