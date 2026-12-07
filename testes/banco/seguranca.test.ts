// Testes de banco: RLS, permissões e funções RPC, rodando as migrações reais
// num Postgres local (PGlite) com dados fictícios.

import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import type { Banco } from '../lib/banco.ts'
import { ANON, consultar, criarBanco, esperarErro, usuario } from '../lib/banco.ts'
import type { Mock } from '../lib/dados.ts'
import { IDS, popular } from '../lib/dados.ts'

const ana = usuario(IDS.ana)
const bia = usuario(IDS.bia)
const carla = usuario(IDS.carla)
const eva = usuario(IDS.eva)
const ze = usuario(IDS.ze)

/** Banco novo e populado para cada teste que altera dados. */
async function cenario(): Promise<{ db: Banco; mock: Mock }> {
  const db = await criarBanco()
  return { db, mock: await popular(db) }
}

// ---------------------------------------------------------------------
// Testes só de leitura: compartilham um banco.
// ---------------------------------------------------------------------
describe('leitura', () => {
  let db: Banco
  let mock: Mock
  before(async () => ({ db, mock } = await cenario()))
  after(() => db.close())

  describe('meu_perfil()', () => {
    const perfil = async (papel: typeof ana) =>
      (await consultar<{ p: Record<string, unknown> }>(db, papel, 'select meu_perfil() as p'))[0].p

    test('psicóloga', async () => {
      assert.deepEqual(await perfil(ana), { tipo: 'psicologa', nome: 'Ana Teste' })
    })
    test('paciente, ainda sem consentimento', async () => {
      assert.deepEqual(await perfil(carla), { tipo: 'paciente', nome: 'Carla Teste', consentiu: false })
    })
    test('conta sem perfil', async () => {
      assert.deepEqual(await perfil(ze), { tipo: 'desconhecido' })
    })
    test('anônimo não pode chamar', async () => {
      assert.match(await esperarErro(db, ANON, 'select meu_perfil()'), /permission denied/)
    })
  })

  describe('isolamento entre psicólogas', () => {
    test('Ana vê só os pacientes dela', async () => {
      const linhas = await consultar<{ nome: string }>(db, ana, 'select nome from paciente order by nome')
      assert.deepEqual(linhas.map((l) => l.nome), ['Carla Teste', 'Davi Teste'])
    })
    test('Bia vê só a Eva', async () => {
      const linhas = await consultar<{ nome: string }>(db, bia, 'select nome from paciente')
      assert.deepEqual(linhas.map((l) => l.nome), ['Eva Teste'])
    })
    test('Bia não vê vínculos, atividades nem entregas da Ana', async () => {
      for (const tabela of ['vinculo', 'atividade', 'entrega']) {
        const linhas = await consultar(db, bia, `select * from ${tabela} where id = $1`, [
          tabela === 'vinculo' ? mock.vinculos.carla : tabela === 'atividade' ? mock.atividadeCarla : mock.entregaCarla,
        ])
        assert.equal(linhas.length, 0, `Bia não deveria ver ${tabela} da Ana`)
      }
    })
    test('psicóloga não lê o perfil de outra psicóloga', async () => {
      assert.equal((await consultar(db, ana, 'select * from psicologa where id = $1', [IDS.bia])).length, 0)
    })
  })

  describe('isolamento entre pacientes', () => {
    test('Carla vê só o próprio cadastro', async () => {
      const linhas = await consultar<{ nome: string }>(db, carla, 'select nome from paciente')
      assert.deepEqual(linhas.map((l) => l.nome), ['Carla Teste'])
    })
    test('Carla vê o perfil da própria psicóloga, não o da outra', async () => {
      const linhas = await consultar<{ nome: string }>(db, carla, 'select nome from psicologa')
      assert.deepEqual(linhas.map((l) => l.nome), ['Ana Teste'])
    })
    test('Eva não vê a entrega da Carla', async () => {
      assert.equal((await consultar(db, eva, 'select * from entrega')).length, 0)
    })
    test('Carla vê a própria entrega', async () => {
      assert.equal((await consultar(db, carla, 'select * from entrega')).length, 1)
    })
  })

  describe('anônimo (só com a chave pública)', () => {
    for (const tabela of ['psicologa', 'paciente', 'vinculo', 'atividade', 'entrega', 'lembrete', 'inscricao_push']) {
      test(`não lê ${tabela} (sem permissão na tabela)`, async () => {
        assert.match(await esperarErro(db, ANON, `select * from ${tabela}`), /permission denied/)
      })
    }
    for (const chamada of [
      'eh_psicologa_do_vinculo(1)',
      'eh_paciente_do_vinculo(1)',
      'vinculo_da_atividade(1)',
      `eh_paciente_da_psicologa('${IDS.ana}')`,
      'eh_psicologa_do_paciente(1)',
      'registrar_consentimento()',
    ]) {
      test(`não chama ${chamada}`, async () => {
        assert.match(await esperarErro(db, ANON, `select ${chamada}`), /permission denied/)
      })
    }
  })

  describe('meus_pacientes()', () => {
    test('lista da Ana com situação de acesso e último diário', async () => {
      const linhas = await consultar<Record<string, unknown>>(
        db,
        ana,
        'select nome, acesso_ativo, consentiu, status_vinculo, ultimo_diario from meus_pacientes()',
      )
      assert.equal(linhas.length, 2)
      const [c, d] = linhas
      assert.equal(c.nome, 'Carla Teste')
      assert.equal(c.acesso_ativo, true)
      assert.equal(c.consentiu, false)
      assert.equal(c.status_vinculo, 'ativo')
      assert.equal(new Date(c.ultimo_diario as string).toISOString(), '2026-12-01T10:00:00.000Z')
      assert.equal(d.nome, 'Davi Teste')
      assert.equal(d.acesso_ativo, false)
      assert.equal(d.ultimo_diario, null)
    })
    test('Bia só recebe a Eva', async () => {
      const linhas = await consultar<{ nome: string }>(db, bia, 'select nome from meus_pacientes()')
      assert.deepEqual(linhas.map((l) => l.nome), ['Eva Teste'])
    })
    test('paciente recebe lista vazia', async () => {
      assert.equal((await consultar(db, carla, 'select * from meus_pacientes()')).length, 0)
    })
    test('anônimo não pode chamar', async () => {
      assert.match(await esperarErro(db, ANON, 'select * from meus_pacientes()'), /permission denied/)
    })
  })
})

// ---------------------------------------------------------------------
// Testes que alteram dados: banco novo em cada um.
// ---------------------------------------------------------------------
describe('consentimento', () => {
  test('registrar_consentimento() marca só os cadastros da própria paciente', async () => {
    const { db } = await cenario()
    await consultar(db, carla, 'select registrar_consentimento()')
    const linhas = await db.query<{ nome: string; consentiu: boolean }>(
      'select nome, consentimento_em is not null as consentiu from paciente order by nome',
    )
    assert.deepEqual(linhas.rows, [
      { nome: 'Carla Teste', consentiu: true },
      { nome: 'Davi Teste', consentiu: false },
      { nome: 'Eva Teste', consentiu: false },
    ])
    const perfil = (await consultar<{ p: { consentiu: boolean } }>(db, carla, 'select meu_perfil() as p'))[0].p
    assert.equal(perfil.consentiu, true)
    await db.close()
  })

  test('chamar de novo não muda a data do primeiro aceite', async () => {
    const { db } = await cenario()
    await consultar(db, carla, 'select registrar_consentimento()')
    const antes = (await db.query<{ c: Date }>(`select consentimento_em c from paciente where usuario_id = $1`, [IDS.carla])).rows[0].c
    await consultar(db, carla, 'select registrar_consentimento()')
    const depois = (await db.query<{ c: Date }>(`select consentimento_em c from paciente where usuario_id = $1`, [IDS.carla])).rows[0].c
    assert.deepEqual(depois, antes)
    await db.close()
  })

  test('psicóloga não consegue marcar o consentimento pela paciente', async () => {
    const { db, mock } = await cenario()
    const erro = await esperarErro(db, ana, 'update paciente set consentimento_em = now() where id = $1', [
      mock.pacientes.carla,
    ])
    assert.match(erro, /permission denied/)
    await db.close()
  })

  test('paciente não consegue editar o próprio cadastro direto', async () => {
    const { db, mock } = await cenario()
    await consultar(db, carla, `update paciente set consentimento_em = now() where id = $1`, [mock.pacientes.carla]).catch(
      () => undefined,
    )
    const r = await db.query(`select 1 from paciente where id = $1 and consentimento_em is not null`, [mock.pacientes.carla])
    assert.equal(r.rows.length, 0)
    await db.close()
  })
})

describe('cadastro de pacientes (permissões de coluna)', () => {
  test('psicóloga pode corrigir telefone do próprio paciente', async () => {
    const { db, mock } = await cenario()
    await consultar(db, ana, `update paciente set telefone = '82955556666' where id = $1`, [mock.pacientes.davi])
    const r = await db.query<{ telefone: string }>('select telefone from paciente where id = $1', [mock.pacientes.davi])
    assert.equal(r.rows[0].telefone, '82955556666')
    await db.close()
  })

  test('psicóloga não troca a conta (usuario_id) ligada ao paciente', async () => {
    const { db, mock } = await cenario()
    const erro = await esperarErro(db, ana, 'update paciente set usuario_id = $1 where id = $2', [IDS.ze, mock.pacientes.davi])
    assert.match(erro, /permission denied/)
    await db.close()
  })

  test('psicóloga não edita paciente de outra psicóloga', async () => {
    const { db, mock } = await cenario()
    await consultar(db, bia, `update paciente set nome = 'Invadido' where id = $1`, [mock.pacientes.carla])
    const r = await db.query<{ nome: string }>('select nome from paciente where id = $1', [mock.pacientes.carla])
    assert.equal(r.rows[0].nome, 'Carla Teste')
    await db.close()
  })

  test('psicóloga não cadastra paciente em nome de outra', async () => {
    const { db } = await cenario()
    const erro = await esperarErro(
      db,
      ana,
      `insert into paciente (criado_por, nome, email) values ($1, 'X', 'x@teste.local')`,
      [IDS.bia],
    )
    assert.match(erro, /row-level security/)
    await db.close()
  })

  test('mesmo CPF pode existir com psicólogas diferentes, não com a mesma', async () => {
    const { db } = await cenario()
    // Bia cadastra a "Carla" (mesmo CPF e e-mail): permitido, a unicidade é por psicóloga.
    await consultar(
      db,
      bia,
      `insert into paciente (criado_por, nome, email, cpf) values ($1, 'Carla na Bia', 'carla@teste.local', '39053344705')`,
      [IDS.bia],
    )
    const erro = await esperarErro(
      db,
      ana,
      `insert into paciente (criado_por, nome, email, cpf) values ($1, 'Carla de novo', 'outra@teste.local', '39053344705')`,
      [IDS.ana],
    )
    assert.match(erro, /duplicate key/)
    await db.close()
  })

  test('CPF inválido é recusado pelo banco', async () => {
    const { db } = await cenario()
    const erro = await esperarErro(
      db,
      ana,
      `insert into paciente (criado_por, nome, email, cpf) values ($1, 'X', 'x@teste.local', '12345678900')`,
      [IDS.ana],
    )
    assert.match(erro, /check constraint/)
    await db.close()
  })
})

describe('perfil de psicóloga', () => {
  test('ninguém vira psicóloga pelo site', async () => {
    const { db } = await cenario()
    const erro = await esperarErro(db, ze, `insert into psicologa (id, nome, crp) values ($1, 'Zé', '15/9999')`, [IDS.ze])
    assert.match(erro, /row-level security|permission denied/)
    await db.close()
  })
})

describe('diário (entregas)', () => {
  test('paciente envia registro na própria atividade', async () => {
    const { db, mock } = await cenario()
    await consultar(db, carla, `insert into entrega (atividade_id, respostas) values ($1, '{"qualidade": 3}')`, [
      mock.atividadeCarla,
    ])
    const r = await db.query('select * from entrega where atividade_id = $1', [mock.atividadeCarla])
    assert.equal(r.rows.length, 2)
    await db.close()
  })

  test('paciente não envia registro na atividade de outra paciente', async () => {
    const { db, mock } = await cenario()
    const erro = await esperarErro(db, eva, `insert into entrega (atividade_id, respostas) values ($1, '{}')`, [
      mock.atividadeCarla,
    ])
    assert.match(erro, /row-level security/)
    await db.close()
  })

  test('paciente não escreve o comentário da psicóloga ao enviar', async () => {
    const { db, mock } = await cenario()
    const erro = await esperarErro(
      db,
      carla,
      `insert into entrega (atividade_id, respostas, comentario_psicologa) values ($1, '{}', 'forjado')`,
      [mock.atividadeCarla],
    )
    assert.match(erro, /row-level security|permission denied/)
    await db.close()
  })

  test('psicóloga comenta e marca como lida; a outra psicóloga não', async () => {
    const { db, mock } = await cenario()
    await consultar(db, bia, `update entrega set comentario_psicologa = 'intrusa' where id = $1`, [mock.entregaCarla])
    await consultar(db, ana, `update entrega set comentario_psicologa = 'Boa noite!', lida_em = now() where id = $1`, [
      mock.entregaCarla,
    ])
    const r = await db.query<{ comentario_psicologa: string }>('select comentario_psicologa from entrega where id = $1', [
      mock.entregaCarla,
    ])
    assert.equal(r.rows[0].comentario_psicologa, 'Boa noite!')
    const vistoPelaCarla = await consultar<{ comentario_psicologa: string }>(
      db,
      carla,
      'select comentario_psicologa from entrega where id = $1',
      [mock.entregaCarla],
    )
    assert.equal(vistoPelaCarla[0].comentario_psicologa, 'Boa noite!')
    await db.close()
  })
})

describe('ligação da conta ao cadastro', () => {
  test('ao criar a conta com o e-mail cadastrado, o paciente é ligado a ela', async () => {
    const { db, mock } = await cenario()
    const novo = (
      await db.query<{ id: string }>(`insert into auth.users (email) values ('DAVI@teste.local') returning id`)
    ).rows[0].id
    const r = await db.query<{ usuario_id: string }>('select usuario_id from paciente where id = $1', [mock.pacientes.davi])
    assert.equal(r.rows[0].usuario_id, novo)
    const perfil = (await consultar<{ p: { tipo: string } }>(db, usuario(novo), 'select meu_perfil() as p'))[0].p
    assert.equal(perfil.tipo, 'paciente')
    await db.close()
  })
})
