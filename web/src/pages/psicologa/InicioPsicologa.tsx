import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Aviso, Botao } from '../../components/ui'
import { dataCurta } from '../../lib/formatos'
import type { PacienteDaLista } from '../../lib/pacientes'
import { buscarMeusPacientes, rotuloSituacao } from '../../lib/pacientes'
import { useSessao } from '../../lib/sessao'
import LayoutPsicologa from './LayoutPsicologa'

type Estado = { tipo: 'carregando' } | { tipo: 'erro' } | { tipo: 'pronto'; pacientes: PacienteDaLista[] }

export default function InicioPsicologa() {
  const { perfil } = useSessao()
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' })
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    let cancelado = false
    buscarMeusPacientes()
      .then((pacientes) => !cancelado && setEstado({ tipo: 'pronto', pacientes }))
      .catch(() => !cancelado && setEstado({ tipo: 'erro' }))
    return () => {
      cancelado = true
    }
  }, [tentativa])

  return (
    <LayoutPsicologa titulo={`Olá, ${perfil?.nome?.split(' ')[0] ?? ''}`}>
      <Link
        to="/p/pacientes/novo"
        className="flex min-h-12 items-center justify-center rounded-xl bg-tema px-4 py-3 text-lg font-medium text-white hover:bg-tema-escuro"
      >
        Cadastrar paciente
      </Link>

      <section className="flex flex-col gap-3" aria-labelledby="titulo-pacientes">
        <h2 id="titulo-pacientes" className="text-xl font-semibold">
          Pacientes
        </h2>

        {estado.tipo === 'carregando' && (
          <p role="status" className="text-tinta/70">
            Carregando…
          </p>
        )}

        {estado.tipo === 'erro' && (
          <>
            <Aviso tipo="erro">Não foi possível carregar seus pacientes. Confira sua internet.</Aviso>
            <Botao
              variante="secundario"
              onClick={() => {
                setEstado({ tipo: 'carregando' })
                setTentativa((t) => t + 1)
              }}
            >
              Tentar de novo
            </Botao>
          </>
        )}

        {estado.tipo === 'pronto' && estado.pacientes.length === 0 && (
          <p className="text-tinta/70">
            Você ainda não cadastrou pacientes. Toque em “Cadastrar paciente” para começar.
          </p>
        )}

        {estado.tipo === 'pronto' && estado.pacientes.length > 0 && (
          <ListaPacientes pacientes={estado.pacientes.filter((p) => p.status_vinculo !== 'encerrado')} />
        )}

        {estado.tipo === 'pronto' && estado.pacientes.some((p) => p.status_vinculo === 'encerrado') && (
          <details className="flex flex-col gap-3">
            <summary className="min-h-12 cursor-pointer content-center text-lg font-medium text-tema">
              Encerrados ({estado.pacientes.filter((p) => p.status_vinculo === 'encerrado').length})
            </summary>
            <div className="mt-3">
              <ListaPacientes pacientes={estado.pacientes.filter((p) => p.status_vinculo === 'encerrado')} />
            </div>
          </details>
        )}
      </section>
    </LayoutPsicologa>
  )
}

function ListaPacientes({ pacientes }: { pacientes: PacienteDaLista[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {pacientes.map((p) => (
        <li key={p.vinculo_id}>
          <Link
            to={`/p/pacientes/${p.paciente_id}`}
            className="flex flex-col gap-1 rounded-xl border-2 border-tinta/10 bg-white p-4 hover:border-tema"
          >
            <span className="text-lg font-medium">{p.nome}</span>
            <span className="text-base text-tinta/70">
              {rotuloSituacao(p)} · {p.acesso_ativo ? 'Já criou a senha' : 'Ainda não criou a senha'}
            </span>
            <span className="text-base text-tinta/70">Último diário: {dataCurta(p.ultimo_diario)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
