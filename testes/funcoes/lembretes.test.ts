// Edge Function enviar-lembretes: handler real, banco de teste e push simulado.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { EnviarPush, Inscricao, ResultadoPush } from '../../supabase/functions/enviar-lembretes/handler.ts'
import { criarHandler } from '../../supabase/functions/enviar-lembretes/handler.ts'
import { consultar, criarBanco, usuario } from '../lib/banco.ts'
import { IDS, popular } from '../lib/dados.ts'
import { criarSupabaseSimulado } from '../lib/supabaseSimulado.ts'

const SEGREDO = 'segredo-de-teste'
// 21:03 de domingo (06/12/2026) em Maceió.
const AS_21_03 = new Date('2026-12-07T00:03:00Z')

/** Push simulado: grava o que seria enviado e responde conforme o endpoint. */
function pushSimulado() {
  const enviados: { endpoint: string; payload: Record<string, unknown> }[] = []
  const enviar: EnviarPush = async (i: Inscricao, payload: string): Promise<ResultadoPush> => {
    if (i.endpoint.includes('expirada')) return 'expirada'
    if (i.endpoint.includes('instavel')) return 'falha'
    enviados.push({ endpoint: i.endpoint, payload: JSON.parse(payload) })
    return 'ok'
  }
  return { enviados, enviar }
}

async function montar(endpoints: string[] = ['https://push.teste/iphone']) {
  const db = await criarBanco()
  const mock = await popular(db)
  const atividade = (
    await consultar<{ id: number }>(
      db,
      usuario(IDS.ana),
      `select criar_atividade($1, 'lembrete', 'Desligar telas', null, null, 'diaria',
         '[{"hora": "21:00", "mensagem": "Hora de deixar as telas de lado"}]'::jsonb) as id`,
      [mock.vinculos.carla],
    )
  )[0].id
  for (const endpoint of endpoints) {
    await db.query(`insert into inscricao_push (usuario_id, endpoint, p256dh, auth) values ($1, $2, 'chave', 'auth')`, [
      IDS.carla,
      endpoint,
    ])
  }
  const push = pushSimulado()
  const supabase = criarSupabaseSimulado(db)
  const handler = criarHandler({
    admin: supabase.admin,
    cronSecret: SEGREDO,
    enviarPush: push.enviar,
    titulo: 'psico-app',
    agora: () => AS_21_03,
  })
  const chamar = (autorizacao: string | null = `Bearer ${SEGREDO}`) =>
    handler(
      new Request('https://funcao.teste', {
        method: 'POST',
        headers: autorizacao ? { Authorization: autorizacao } : {},
      }),
    )
  return { db, atividade, push, chamar }
}

describe('enviar-lembretes', () => {
  test('sem o segredo, ou com segredo errado: 401 e nada enviado', async () => {
    const { db, push, chamar } = await montar()
    assert.equal((await chamar(null)).status, 401)
    assert.equal((await chamar('Bearer errado')).status, 401)
    assert.equal(push.enviados.length, 0)
    await db.close()
  })

  test('envia o lembrete devido, com texto genérico no título e link para a atividade', async () => {
    const { db, atividade, push, chamar } = await montar()
    const r = await chamar()
    assert.equal(r.status, 200)
    assert.deepEqual(await r.json(), { lembretes: 1, notificacoes: 1, falhas: 0, removidas: 0 })

    const envio = (await db.query<{ id: number }>('select id from envio_notificacao')).rows[0]
    assert.deepEqual(push.enviados, [
      {
        endpoint: 'https://push.teste/iphone',
        payload: {
          title: 'psico-app',
          body: 'Hora de deixar as telas de lado',
          url: `/a/${atividade}?envio=${envio.id}`,
          envio_id: envio.id,
        },
      },
    ])
    const l = await db.query<{ ultimo_envio: Date }>('select ultimo_envio from lembrete where atividade_id = $1', [atividade])
    assert.equal(l.rows[0].ultimo_envio.toISOString(), AS_21_03.toISOString())
    await db.close()
  })

  test('rodar de novo no mesmo dia não manda duas vezes', async () => {
    const { db, push, chamar } = await montar()
    await chamar()
    const r = await chamar()
    assert.deepEqual(await r.json(), { lembretes: 0, notificacoes: 0, falhas: 0, removidas: 0 })
    assert.equal(push.enviados.length, 1)
    await db.close()
  })

  test('manda para todos os aparelhos da paciente e remove inscrição expirada', async () => {
    const { db, push, chamar } = await montar([
      'https://push.teste/iphone',
      'https://push.teste/android',
      'https://push.teste/expirada',
      'https://push.teste/instavel',
    ])
    const r = await chamar()
    assert.deepEqual(await r.json(), { lembretes: 1, notificacoes: 2, falhas: 1, removidas: 1 })
    assert.deepEqual(push.enviados.map((e) => e.endpoint).sort(), ['https://push.teste/android', 'https://push.teste/iphone'])
    const restantes = await db.query<{ endpoint: string }>('select endpoint from inscricao_push order by endpoint')
    assert.deepEqual(
      restantes.rows.map((x) => x.endpoint),
      ['https://push.teste/android', 'https://push.teste/instavel', 'https://push.teste/iphone'],
    )
    await db.close()
  })

  test('paciente sem notificações ativadas: registra o lembrete, mas não envia nada', async () => {
    const { db, push, chamar } = await montar([])
    const r = await chamar()
    assert.deepEqual(await r.json(), { lembretes: 1, notificacoes: 0, falhas: 0, removidas: 0 })
    assert.equal(push.enviados.length, 0)
    await db.close()
  })

  test('só aceita POST', async () => {
    const { db } = await montar()
    const h = criarHandler({
      admin: criarSupabaseSimulado(db).admin,
      cronSecret: SEGREDO,
      enviarPush: async () => 'ok',
      titulo: 'x',
    })
    assert.equal((await h(new Request('https://funcao.teste', { method: 'GET' }))).status, 405)
    await db.close()
  })
})
