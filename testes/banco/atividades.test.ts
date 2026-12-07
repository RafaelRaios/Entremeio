// Atividades, respostas (entregas) e seleção dos lembretes a enviar.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { Banco } from '../lib/banco.ts'
import { ANON, consultar, criarBanco, esperarErro, SERVIDOR, usuario } from '../lib/banco.ts'
import type { Mock } from '../lib/dados.ts'
import { IDS, popular } from '../lib/dados.ts'

const ana = usuario(IDS.ana)
const bia = usuario(IDS.bia)
const carla = usuario(IDS.carla)
const eva = usuario(IDS.eva)

async function cenario(): Promise<{ db: Banco; mock: Mock }> {
  const db = await criarBanco()
  return { db, mock: await popular(db) }
}

type NovaAtividade = {
  tipo?: 'lembrete' | 'texto'
  titulo?: string
  recorrencia?: 'unica' | 'diaria'
  link?: string | null
  lembretes?: { hora: string; mensagem: string; dias_semana?: number[] }[]
}

/** Cria uma atividade como a psicóloga dona do vínculo, pela RPC do app. */
async function criar(db: Banco, quem: ReturnType<typeof usuario>, vinculo: number, a: NovaAtividade = {}) {
  const linhas = await consultar<{ id: number }>(
    db,
    quem,
    'select criar_atividade($1, $2, $3, $4, $5, $6, $7::jsonb) as id',
    [
      vinculo,
      a.tipo ?? 'lembrete',
      a.titulo ?? 'Desligar as telas',
      'Uma hora antes de dormir.',
      a.link ?? null,
      a.recorrencia ?? 'diaria',
      JSON.stringify(a.lembretes ?? [{ hora: '21:00', mensagem: 'Hora de desligar as telas' }]),
    ],
  )
  return linhas[0].id
}

describe('criar_atividade()', () => {
  test('psicóloga cria atividade com lembretes para o próprio paciente', async () => {
    const { db, mock } = await cenario()
    const id = await criar(db, ana, mock.vinculos.carla, {
      link: 'https://exemplo.org/video',
      lembretes: [
        { hora: '21:00', mensagem: 'Telas de lado' },
        { hora: '07:30', mensagem: 'Bom dia', dias_semana: [1, 3, 5] },
      ],
    })
    const a = (await db.query<Record<string, unknown>>('select tipo, link, recorrencia, status from atividade where id = $1', [id])).rows[0]
    assert.deepEqual(a, { tipo: 'lembrete', link: 'https://exemplo.org/video', recorrencia: 'diaria', status: 'pendente' })
    const l = await db.query<{ hora: string; dias_semana: number[] }>(
      'select hora::text, dias_semana from lembrete where atividade_id = $1 order by hora',
      [id],
    )
    assert.deepEqual(l.rows, [
      { hora: '07:30:00', dias_semana: [1, 3, 5] },
      { hora: '21:00:00', dias_semana: [0, 1, 2, 3, 4, 5, 6] },
    ])
    await db.close()
  })

  test('outra psicóloga não cria atividade no paciente que não é dela', async () => {
    const { db, mock } = await cenario()
    assert.match(await esperarErro(db, bia, 'select criar_atividade($1, $2, $3)', [mock.vinculos.carla, 'texto', 'X']), /Paciente não encontrado/)
    await db.close()
  })

  test('paciente não cria atividade', async () => {
    const { db, mock } = await cenario()
    assert.match(await esperarErro(db, carla, 'select criar_atividade($1, $2, $3)', [mock.vinculos.carla, 'texto', 'X']), /Paciente não encontrado/)
    await db.close()
  })

  test('anônimo não chama', async () => {
    const { db, mock } = await cenario()
    assert.match(await esperarErro(db, ANON, 'select criar_atividade($1, $2, $3)', [mock.vinculos.carla, 'texto', 'X']), /permission denied/)
    await db.close()
  })

  test('tudo ou nada: lembrete inválido desfaz a atividade', async () => {
    const { db, mock } = await cenario()
    await esperarErro(db, ana, 'select criar_atividade($1, $2, $3, null, null, $4, $5::jsonb)', [
      mock.vinculos.carla,
      'lembrete',
      'Com lembrete ruim',
      'diaria',
      JSON.stringify([{ hora: '21:00', mensagem: 'ok', dias_semana: [9] }]),
    ])
    const n = await db.query(`select 1 from atividade where titulo = 'Com lembrete ruim'`)
    assert.equal(n.rows.length, 0)
    await db.close()
  })

  test('link precisa ser http(s)', async () => {
    const { db, mock } = await cenario()
    const erro = await esperarErro(db, ana, 'select criar_atividade($1, $2, $3, null, $4)', [
      mock.vinculos.carla,
      'lembrete',
      'Link ruim',
      'javascript:alert(1)',
    ])
    assert.match(erro, /check constraint/)
    await db.close()
  })

  test('paciente vê as próprias atividades e lembretes; a outra paciente não', async () => {
    const { db, mock } = await cenario()
    await criar(db, ana, mock.vinculos.carla)
    assert.equal((await consultar(db, carla, `select * from atividade where tipo = 'lembrete'`)).length, 1)
    assert.equal((await consultar(db, carla, 'select * from lembrete')).length, 1)
    assert.equal((await consultar(db, eva, `select * from atividade where tipo = 'lembrete'`)).length, 0)
    assert.equal((await consultar(db, eva, 'select * from lembrete')).length, 0)
    await db.close()
  })
})

describe('respostas da paciente (entrega)', () => {
  test('lembrete: marca "fiz" e a data é a do dia no fuso dela', async () => {
    const { db, mock } = await cenario()
    const id = await criar(db, ana, mock.vinculos.carla)
    await consultar(db, carla, `insert into entrega (atividade_id, respostas) values ($1, '{"feito": true}')`, [id])
    const r = await db.query<{ ok: boolean }>(
      `select referente_a = (now() at time zone 'America/Maceio')::date as ok from entrega where atividade_id = $1`,
      [id],
    )
    assert.equal(r.rows[0].ok, true)
    await db.close()
  })

  test('lembrete: sem dizer se fez, é recusado', async () => {
    const { db, mock } = await cenario()
    const id = await criar(db, ana, mock.vinculos.carla)
    assert.match(await esperarErro(db, carla, `insert into entrega (atividade_id, respostas) values ($1, '{}')`, [id]), /Informe se fez/)
    await db.close()
  })

  test('diária: só um registro por dia', async () => {
    const { db, mock } = await cenario()
    const id = await criar(db, ana, mock.vinculos.carla)
    await consultar(db, carla, `insert into entrega (atividade_id, respostas) values ($1, '{"feito": true}')`, [id])
    const erro = await esperarErro(db, carla, `insert into entrega (atividade_id, respostas) values ($1, '{"feito": false}')`, [id])
    assert.match(erro, /duplicate key|entrega_uma_por_dia/)
    await db.close()
  })

  test('paciente não escolhe a data do registro', async () => {
    const { db, mock } = await cenario()
    const id = await criar(db, ana, mock.vinculos.carla)
    const erro = await esperarErro(
      db,
      carla,
      `insert into entrega (atividade_id, respostas, enviado_em) values ($1, '{"feito": true}', '2020-01-01')`,
      [id],
    )
    assert.match(erro, /permission denied/)
    await db.close()
  })

  test('escrita: texto vazio é recusado; com texto, aceito', async () => {
    const { db, mock } = await cenario()
    const id = await criar(db, ana, mock.vinculos.carla, { tipo: 'texto', titulo: 'Carta para mim' })
    assert.match(await esperarErro(db, carla, `insert into entrega (atividade_id, texto) values ($1, '   ')`, [id]), /Escreva sua resposta/)
    await consultar(db, carla, `insert into entrega (atividade_id, texto) values ($1, 'Querida eu...')`, [id])
    assert.equal((await consultar(db, ana, 'select * from entrega where atividade_id = $1', [id])).length, 1)
    await db.close()
  })

  test('única: depois de respondida vira "entregue" e não aceita outra resposta', async () => {
    const { db, mock } = await cenario()
    const id = await criar(db, ana, mock.vinculos.carla, { tipo: 'texto', recorrencia: 'unica' })
    await consultar(db, carla, `insert into entrega (atividade_id, texto) values ($1, 'Feito')`, [id])
    const st = await db.query<{ status: string }>('select status from atividade where id = $1', [id])
    assert.equal(st.rows[0].status, 'entregue')
    // Mesmo em outro dia (inserção administrativa com outra data), continua bloqueado.
    const erro = await esperarErro(db, SERVIDOR, `insert into entrega (atividade_id, texto, enviado_em) values ($1, 'de novo', now() + interval '2 days')`, [id])
    assert.match(erro, /já foi respondida/)
    await db.close()
  })

  test('atividade encerrada não aceita resposta', async () => {
    const { db, mock } = await cenario()
    const id = await criar(db, ana, mock.vinculos.carla)
    await consultar(db, ana, `update atividade set status = 'cancelada' where id = $1`, [id])
    assert.match(await esperarErro(db, carla, `insert into entrega (atividade_id, respostas) values ($1, '{"feito": true}')`, [id]), /encerrada/)
    await db.close()
  })

  test('psicóloga não altera a resposta da paciente, só comenta', async () => {
    const { db, mock } = await cenario()
    const erro = await esperarErro(db, ana, `update entrega set respostas = '{"qualidade": 1}' where id = $1`, [mock.entregaCarla])
    assert.match(erro, /permission denied/)
    await db.close()
  })
})

describe('notificações', () => {
  test('paciente_tem_push(): só a psicóloga da paciente vê, e só sim/não', async () => {
    const { db, mock } = await cenario()
    const tem = async (quem: ReturnType<typeof usuario>) =>
      (await consultar<{ t: boolean }>(db, quem, 'select paciente_tem_push($1) t', [mock.pacientes.carla]))[0].t
    assert.equal(await tem(ana), false)
    await consultar(db, carla, `insert into inscricao_push (usuario_id, endpoint, p256dh, auth) values ($1, 'https://push.teste/1', 'k', 'a')`, [IDS.carla])
    assert.equal(await tem(ana), true)
    assert.equal(await tem(bia), false, 'a Bia não descobre nada sobre a paciente da Ana')
    await db.close()
  })

  test('paciente não cadastra inscrição de push em nome de outra pessoa', async () => {
    const { db } = await cenario()
    const erro = await esperarErro(db, carla, `insert into inscricao_push (usuario_id, endpoint, p256dh, auth) values ($1, 'https://push.teste/x', 'k', 'a')`, [IDS.eva])
    assert.match(erro, /row-level security/)
    await db.close()
  })

  test('marcar_notificacao_aberta(): só a dona marca, e só a primeira vez conta', async () => {
    const { db, mock } = await cenario()
    const atividade = await criar(db, ana, mock.vinculos.carla)
    const lembrete = (await db.query<{ id: number }>('select id from lembrete where atividade_id = $1', [atividade])).rows[0].id
    const envio = (await db.query<{ id: number }>('insert into envio_notificacao (lembrete_id) values ($1) returning id', [lembrete])).rows[0].id

    await consultar(db, eva, 'select marcar_notificacao_aberta($1)', [envio])
    assert.equal((await db.query('select 1 from envio_notificacao where id = $1 and aberto_em is not null', [envio])).rows.length, 0)

    await consultar(db, carla, 'select marcar_notificacao_aberta($1)', [envio])
    const primeira = (await db.query<{ a: Date }>('select aberto_em a from envio_notificacao where id = $1', [envio])).rows[0].a
    assert.ok(primeira)
    await consultar(db, carla, 'select marcar_notificacao_aberta($1)', [envio])
    const segunda = (await db.query<{ a: Date }>('select aberto_em a from envio_notificacao where id = $1', [envio])).rows[0].a
    assert.deepEqual(segunda, primeira)
    await db.close()
  })
})

describe('lembretes_devidos()', () => {
  // Carla está em America/Maceio (UTC-3, sem horário de verão).
  // 2026-12-06 é domingo (dia 0). 00:03 UTC do dia 7 = 21:03 do dia 6 em Maceió.
  const AS_21_03 = '2026-12-07T00:03:00Z'

  async function preparar(lembrete: { hora?: string; dias_semana?: number[] } = {}) {
    const { db, mock } = await cenario()
    const atividade = await criar(db, ana, mock.vinculos.carla, {
      lembretes: [{ hora: lembrete.hora ?? '21:00', mensagem: 'Telas de lado', dias_semana: lembrete.dias_semana }],
    })
    const devidos = async (agora = AS_21_03) =>
      (await consultar<{ atividade_id: number; usuario_id: string; mensagem: string }>(
        db,
        { tipo: 'servidor' },
        'select atividade_id, usuario_id, mensagem from lembretes_devidos($1)',
        [agora],
      ))
    return { db, mock, atividade, devidos }
  }

  test('dentro da janela de 10 minutos depois do horário: devido', async () => {
    const { db, atividade, devidos } = await preparar()
    assert.deepEqual(await devidos(), [{ atividade_id: atividade, usuario_id: IDS.carla, mensagem: 'Telas de lado' }])
    await db.close()
  })

  test('antes do horário e depois da janela: não', async () => {
    const { db, devidos } = await preparar()
    assert.equal((await devidos('2026-12-06T23:59:00Z')).length, 0) // 20:59
    assert.equal((await devidos('2026-12-07T00:10:00Z')).length, 0) // 21:10
    await db.close()
  })

  test('dia da semana fora da lista: não', async () => {
    const { db, devidos } = await preparar({ dias_semana: [1, 2, 3, 4, 5] })
    assert.equal((await devidos()).length, 0)
    await db.close()
  })

  test('já enviado hoje: não; enviado ontem: sim', async () => {
    const { db, atividade, devidos } = await preparar()
    await db.query(`update lembrete set ultimo_envio = '2026-12-07T00:01:00Z' where atividade_id = $1`, [atividade])
    assert.equal((await devidos()).length, 0)
    await db.query(`update lembrete set ultimo_envio = '2026-12-06T00:01:00Z' where atividade_id = $1`, [atividade])
    assert.equal((await devidos()).length, 1)
    await db.close()
  })

  test('paciente já respondeu hoje: não lembra de novo', async () => {
    const { db, atividade, devidos } = await preparar()
    await db.query(`insert into entrega (atividade_id, respostas, enviado_em) values ($1, '{"feito": true}', '2026-12-06T15:00:00Z')`, [atividade])
    assert.equal((await devidos()).length, 0)
    await db.close()
  })

  test('lembrete desativado ou atividade encerrada: não', async () => {
    const { db, atividade, devidos } = await preparar()
    await db.query('update lembrete set ativo = false where atividade_id = $1', [atividade])
    assert.equal((await devidos()).length, 0)
    await db.query('update lembrete set ativo = true where atividade_id = $1', [atividade])
    await db.query(`update atividade set status = 'cancelada' where id = $1`, [atividade])
    assert.equal((await devidos()).length, 0)
    await db.close()
  })

  test('paciente sem conta ainda (Davi): não', async () => {
    const { db, mock } = await cenario()
    await criar(db, ana, mock.vinculos.davi)
    const r = await consultar(db, { tipo: 'servidor' }, 'select * from lembretes_devidos($1)', [AS_21_03])
    assert.equal(r.length, 0)
    await db.close()
  })

  test('só o servidor chama; psicóloga e paciente não', async () => {
    const { db } = await cenario()
    assert.match(await esperarErro(db, ana, 'select * from lembretes_devidos()'), /permission denied/)
    assert.match(await esperarErro(db, carla, 'select * from lembretes_devidos()'), /permission denied/)
    await db.close()
  })
})
