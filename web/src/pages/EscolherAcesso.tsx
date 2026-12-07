import { Link, Navigate } from 'react-router'
import { Carregando, Tela } from '../components/ui'
import { APP_DESCRICAO, APP_NOME } from '../config'
import { destinoDoPerfil } from '../lib/perfil'
import { useSessao } from '../lib/sessao'

const estiloOpcao =
  'flex min-h-20 flex-col justify-center rounded-xl border-2 px-5 py-4 text-left'

/** Primeira tela: a pessoa escolhe se entra como paciente ou como psicóloga. */
export default function EscolherAcesso() {
  const { carregando, sessao, perfil } = useSessao()

  if (carregando) return <Carregando />
  if (sessao && perfil) return <Navigate to={destinoDoPerfil(perfil)} replace />

  return (
    <Tela titulo={APP_NOME}>
      <p>{APP_DESCRICAO}</p>
      <nav aria-label="Como você quer entrar" className="flex flex-col gap-4">
        <Link
          to="/login/paciente"
          className={`${estiloOpcao} border-tema bg-tema text-white hover:bg-tema-escuro`}
        >
          <span className="text-xl font-semibold">Sou paciente</span>
          <span className="text-base opacity-90">Diário, lembretes e tarefas entre as sessões</span>
        </Link>
        <Link
          to="/login/psicologa"
          className={`${estiloOpcao} border-tema bg-white text-tema hover:bg-tema/10`}
        >
          <span className="text-xl font-semibold">Sou psicóloga</span>
          <span className="text-base text-tinta/70">Acompanhar pacientes e cadastrar novos</span>
        </Link>
      </nav>
    </Tela>
  )
}
