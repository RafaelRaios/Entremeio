// Dados fictícios (mock) para os testes. Nenhum dado real.
//
//  Psicóloga Ana ── Carla (tem conta, criou senha, tem diário com 1 registro)
//               └── Davi  (cadastrado, ainda sem conta)
//  Psicóloga Bia ── Eva   (tem conta, criou senha)
//  Zé: conta sem perfil nenhum (nem psicóloga nem paciente)

import type { Banco } from './banco.ts'

export const IDS = {
  ana: '00000000-0000-4000-8000-00000000a0a0',
  bia: '00000000-0000-4000-8000-00000000b0b0',
  carla: '00000000-0000-4000-8000-00000000c0c0',
  eva: '00000000-0000-4000-8000-00000000e0e0',
  ze: '00000000-0000-4000-8000-00000000f0f0',
} as const

// CPFs fictícios, mas com dígitos verificadores válidos.
export const CPFS = {
  ana: '52998224725',
  bia: '11144477735',
  carla: '39053344705',
  davi: '15350946056',
  eva: '74682489070',
  novo: '86288366757',
} as const

export type Mock = {
  pacientes: { carla: number; davi: number; eva: number }
  vinculos: { carla: number; davi: number; eva: number }
  atividadeCarla: number
  entregaCarla: number
}

/** Popula o banco com o cenário acima. Roda como superusuário (como o painel/seed). */
export async function popular(db: Banco): Promise<Mock> {
  await db.exec(`
    insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
      ('${IDS.ana}',   'ana@teste.local',   'hash', now()),
      ('${IDS.bia}',   'bia@teste.local',   'hash', now()),
      ('${IDS.carla}', 'carla@teste.local', 'hash', now()),
      ('${IDS.eva}',   'eva@teste.local',   'hash', now()),
      ('${IDS.ze}',    'ze@teste.local',    'hash', now());

    insert into psicologa (id, nome, crp, cpf, telefone) values
      ('${IDS.ana}', 'Ana Teste', '15/0001', '${CPFS.ana}', '82900000001'),
      ('${IDS.bia}', 'Bia Teste', '15/0002', '${CPFS.bia}', '82900000002');
  `)

  // O trigger ligar_paciente_ao_cadastro só age quando a conta é criada; aqui as
  // contas já existem, então ligamos usuario_id direto (como faz a Edge Function).
  const paciente = async (criadoPor: string, nome: string, email: string, cpf: string, usuarioId: string | null) =>
    (
      await db.query<{ id: number }>(
        `insert into paciente (criado_por, nome, email, cpf, telefone, usuario_id)
         values ($1, $2, $3, $4, '82911112222', $5) returning id`,
        [criadoPor, nome, email, cpf, usuarioId],
      )
    ).rows[0].id

  const carla = await paciente(IDS.ana, 'Carla Teste', 'carla@teste.local', CPFS.carla, IDS.carla)
  const davi = await paciente(IDS.ana, 'Davi Teste', 'davi@teste.local', CPFS.davi, null)
  const eva = await paciente(IDS.bia, 'Eva Teste', 'eva@teste.local', CPFS.eva, IDS.eva)

  const vinculo = async (psicologa: string, pacienteId: number) =>
    (
      await db.query<{ id: number }>(
        `insert into vinculo (psicologa_id, paciente_id) values ($1, $2) returning id`,
        [psicologa, pacienteId],
      )
    ).rows[0].id

  const vinculos = {
    carla: await vinculo(IDS.ana, carla),
    davi: await vinculo(IDS.ana, davi),
    eva: await vinculo(IDS.bia, eva),
  }

  const atividadeCarla = (
    await db.query<{ id: number }>(
      `insert into atividade (vinculo_id, modelo_id, tipo, titulo, recorrencia)
       values ($1, 1, 'diario_sono', 'Diário do sono', 'diaria') returning id`,
      [vinculos.carla],
    )
  ).rows[0].id

  const entregaCarla = (
    await db.query<{ id: number }>(
      `insert into entrega (atividade_id, respostas, enviado_em)
       values ($1, '{"qualidade": 4}', '2026-12-01T10:00:00Z') returning id`,
      [atividadeCarla],
    )
  ).rows[0].id

  return { pacientes: { carla, davi, eva }, vinculos, atividadeCarla, entregaCarla }
}
