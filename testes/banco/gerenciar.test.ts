// Psicóloga gerencia os próprios pacientes: editar, pausar, encerrar,
// retomar e excluir. O paciente é entidade fraca da psicóloga: nada disso
// pode tocar na conta dele nem no cadastro dele com outra psicóloga.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { Banco } from '../lib/banco.ts'
import { consultar, criarBanco, esperarErro, SERVIDOR, usuario } from '../lib/banco.ts'
import type { Mock } from '../lib/dados.ts'
import { IDS, popular } from '../lib/dados.ts'

const ana = usuario(IDS.ana)
const bia = usuario(IDS.bia)
const carla = usuario(IDS.carla)

/** Carla confirmou o cadastro com a Ana e também é paciente da Bia. */
async function cenario(): Promise<{ db: Banco; mock: Mock; carlaDaBia: number }> {
  const db = await criarBanco()
  const mock = await popular(db)
  await db.query('update paciente set consentimento_em = now() where usuario_id = $1', [IDS.carla])
  const carlaDaBia = (
    await db.query<{ id: number }>(
      `insert into paciente (criado_por, nome, email, cpf, telefone, usuario_id, consentimento_em)
       values ($1, 'Carla (Bia)', 'carla@teste.local', '39053344705', '82911112222', $2, now()) returning id`,
      [IDS.bia, IDS.carla],
    )
  ).rows[0].id
  await db.query(`insert into vinculo (psicologa_id, paciente_id) values ($1, $2)`, [IDS.bia, carlaDaBia])
  return { db, mock, carlaDaBia }
}

const situacao = async (db: Banco, pacienteId: number) =>
  (await db.query<{ status: string; data_fim: string | null }>('select status, data_fim from vinculo where paciente_id = $1', [pacienteId]))
    .rows[0]

describe('gerenciar pacientes', () => {
  test('edita nome e telefone, mas não e-mail nem CPF', async () => {
    const { db, mock } = await cenario()
    await consultar(db, ana, `update paciente set nome = 'Carla Nova', telefone = '82933334444' where id = $1`, [
      mock.pacientes.carla,
    ])
    const p = (await db.query<{ nome: string }>('select nome from paciente where id = $1', [mock.pacientes.carla])).rows[0]
    assert.equal(p.nome, 'Carla Nova')
    assert.match(
      await esperarErro(db, ana, `update paciente set email = 'x@teste.local' where id = $1`, [mock.pacientes.carla]),
      /permission denied/,
    )
    assert.match(
      await esperarErro(db, ana, `update paciente set cpf = '15350946056' where id = $1`, [mock.pacientes.carla]),
      /permission denied/,
    )
    await db.close()
  })

  test('editar o próprio cadastro não muda o cadastro da mesma pessoa com outra psicóloga', async () => {
    const { db, mock, carlaDaBia } = await cenario()
    await consultar(db, ana, `update paciente set nome = 'Carla Nova' where id = $1`, [mock.pacientes.carla])
    const daBia = (await db.query<{ nome: string }>('select nome from paciente where id = $1', [carlaDaBia])).rows[0]
    assert.equal(daBia.nome, 'Carla (Bia)')
    // e a Ana não consegue editar o da Bia (o RLS esconde a linha)
    await consultar(db, ana, `update paciente set nome = 'Invasão' where id = $1`, [carlaDaBia])
    assert.equal((await db.query<{ nome: string }>('select nome from paciente where id = $1', [carlaDaBia])).rows[0].nome, 'Carla (Bia)')
    await db.close()
  })

  test('pausar para os lembretes; retomar volta', async () => {
    const { db, mock } = await cenario()
    const devidos = async () =>
      (await consultar(db, SERVIDOR, `select * from lembretes_devidos(now())`)).length
    await db.query(
      `insert into lembrete (atividade_id, hora, mensagem, dias_semana)
       values ($1, ((now() at time zone 'America/Maceio') - interval '1 minute')::time, 'Hora de dormir', '{0,1,2,3,4,5,6}')`,
      [mock.atividadeCarla],
    )
    const antes = await devidos()
    assert.ok(antes >= 1, 'com o vínculo ativo, o lembrete é devido')

    await consultar(db, ana, `select alterar_situacao($1, 'pausado')`, [mock.pacientes.carla])
    assert.equal((await situacao(db, mock.pacientes.carla)).status, 'pausado')
    assert.equal(await devidos(), antes - 1, 'pausado: sem lembrete')

    // pausado: a paciente ainda vê as atividades
    assert.equal((await consultar(db, carla, 'select id from atividade where id = $1', [mock.atividadeCarla])).length, 1)

    await consultar(db, ana, `select alterar_situacao($1, 'ativo')`, [mock.pacientes.carla])
    assert.equal(await devidos(), antes)
    await db.close()
  })

  test('encerrar: a paciente deixa de ver e de responder; retomar devolve o acesso', async () => {
    const { db, mock } = await cenario()
    await consultar(db, ana, `select alterar_situacao($1, 'encerrado')`, [mock.pacientes.carla])
    const s = await situacao(db, mock.pacientes.carla)
    assert.equal(s.status, 'encerrado')
    assert.ok(s.data_fim, 'registra a data de fim')

    assert.equal((await consultar(db, carla, 'select id from atividade where id = $1', [mock.atividadeCarla])).length, 0)
    assert.match(
      await esperarErro(db, carla, `insert into entrega (atividade_id, respostas) values ($1, '{}')`, [mock.atividadeCarla]),
      /row-level security|permission denied/,
    )

    await consultar(db, ana, `select alterar_situacao($1, 'ativo')`, [mock.pacientes.carla])
    const depois = await situacao(db, mock.pacientes.carla)
    assert.equal(depois.status, 'ativo')
    assert.equal(depois.data_fim, null)
    assert.equal((await consultar(db, carla, 'select id from atividade where id = $1', [mock.atividadeCarla])).length, 1)
    await db.close()
  })

  test('encerrar com uma psicóloga não afeta o acompanhamento com a outra', async () => {
    const { db, mock, carlaDaBia } = await cenario()
    await consultar(db, ana, `select alterar_situacao($1, 'encerrado')`, [mock.pacientes.carla])
    assert.equal((await situacao(db, carlaDaBia)).status, 'ativo')
    const perfil = await consultar<{ p: { tipo: string } }>(db, carla, 'select meu_perfil() p')
    assert.equal(perfil[0].p.tipo, 'paciente', 'a Carla continua paciente (da Bia)')
    await db.close()
  })

  test('mudanças inválidas são recusadas', async () => {
    const { db, mock } = await cenario()
    assert.match(await esperarErro(db, ana, `select alterar_situacao($1, 'convidado')`, [mock.pacientes.carla]), /Não é possível/)
    assert.match(await esperarErro(db, ana, `select alterar_situacao($1, 'ativo')`, [mock.pacientes.carla]), /Não é possível/)
    assert.match(await esperarErro(db, ana, `select alterar_situacao($1, 'xyz')`, [mock.pacientes.carla]), /Não é possível/)
    await db.close()
  })

  test('outra psicóloga não muda a situação', async () => {
    const { db, mock } = await cenario()
    assert.match(await esperarErro(db, bia, `select alterar_situacao($1, 'encerrado')`, [mock.pacientes.carla]), /não encontrado/)
    assert.equal((await situacao(db, mock.pacientes.carla)).status, 'ativo')
    await db.close()
  })

  test('excluir exige encerrar antes; depois apaga só o cadastro e os dados com esta psicóloga', async () => {
    const { db, mock, carlaDaBia } = await cenario()
    assert.match(await esperarErro(db, ana, 'select excluir_paciente($1)', [mock.pacientes.carla]), /Encerre o acompanhamento/)

    await consultar(db, ana, `select alterar_situacao($1, 'encerrado')`, [mock.pacientes.carla])
    await consultar(db, ana, 'select excluir_paciente($1)', [mock.pacientes.carla])

    assert.equal((await db.query('select 1 from paciente where id = $1', [mock.pacientes.carla])).rows.length, 0)
    assert.equal((await db.query('select 1 from atividade where id = $1', [mock.atividadeCarla])).rows.length, 0)
    assert.equal((await db.query('select 1 from entrega where id = $1', [mock.entregaCarla])).rows.length, 0)
    // a conta e o cadastro com a Bia ficam
    assert.equal((await db.query('select 1 from auth.users where id = $1', [IDS.carla])).rows.length, 1)
    assert.equal((await db.query('select 1 from paciente where id = $1', [carlaDaBia])).rows.length, 1)
    await db.close()
  })
})
