import { Botao, Tela } from '../../components/ui'
import { useSessao } from '../../lib/sessao'

// Área da psicóloga. A lista de pacientes e o convite entram na Fase 2.
export default function InicioPsicologa() {
  const { perfil, sair } = useSessao()
  return (
    <Tela titulo={`Olá, ${perfil?.nome?.split(' ')[0] ?? ''}`}>
      <p>Você entrou na área da psicóloga. A lista de pacientes chega na próxima etapa.</p>
      <Botao variante="secundario" onClick={() => void sair()}>
        Sair
      </Botao>
    </Tela>
  )
}
