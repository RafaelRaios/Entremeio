// Testes das Edge Functions: o handler real, com o Supabase simulado
// (banco de teste com as migrações reais + RLS).

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { criarHandler as criarConvidar } from '../../supabase/functions/convidar-paciente/handler.ts'
import { criarHandler as criarReenviar } from '../../supabase/functions/reenviar-acesso/handler.ts'
import type { Banco } from '../lib/banco.ts'
import { criarBanco } from '../lib/banco.ts'
import { CPFS, IDS, popular } from '../lib/dados.ts'
import { criarSupabaseSimulado, tokenDe } from '../lib/supabaseSimulado.ts'

const SITE = 'https://app.teste'

async function montar() {
  const db = await criarBanco()
  const mock = await popular(db)
  const supabase = criarSupabaseSimulado(db)
  const deps = { admin: supabase.admin, clienteDoUsuario: supabase.clienteDoUsuario, siteUrl: SITE }
  return { db, mock, supabase, convidar: criarConvidar(deps), reenviar: criarReenviar(deps) }
}

function post(corpo: unknown, quem?: string): Request {
  return new Request('https://funcao.teste', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(quem ? { Authorization: tokenDe(quem) } : {}) },
    body: JSON.stringify(corpo),
  })
}

const NOVO = {
  nome: 'Fábio Novo',
  cpf: '862.883.667-57',
  telefone: '(82) 98888-7777',
  email: 'Fabio@Teste.local',
}

async function fechar(db: Banco) {
  await db.close()
}

describe('convidar-paciente', () => {
  test('sem login: 401', async () => {
    const { db, convidar } = await montar()
    const r = await convidar(post(NOVO))
    assert.equal(r.status, 401)
    await fechar(db)
  })

  test('paciente tentando cadastrar: 403', async () => {
    const { db, convidar } = await montar()
    const r = await convidar(post(NOVO, IDS.carla))
    assert.equal(r.status, 403)
    await fechar(db)
  })

  test('responde ao preflight CORS', async () => {
    const { db, convidar } = await montar()
    const r = await convidar(new Request('https://funcao.teste', { method: 'OPTIONS' }))
    assert.equal(r.status, 200)
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*')
    await fechar(db)
  })

  test('dados inválidos: 400 com as mensagens', async () => {
    const { db, convidar } = await montar()
    const r = await convidar(post({ nome: 'X', cpf: '123', telefone: '1', email: 'nao' }, IDS.ana))
    assert.equal(r.status, 400)
    const corpo = (await r.json()) as { erro: string }
    for (const trecho of ['Nome', 'E-mail', 'CPF', 'Telefone']) assert.match(corpo.erro, new RegExp(trecho))
    await fechar(db)
  })

  test('cadastro novo: cria paciente, vínculo e conta, e devolve link e WhatsApp', async () => {
    const { db, convidar, supabase } = await montar()
    const r = await convidar(post(NOVO, IDS.ana))
    assert.equal(r.status, 201)
    const corpo = (await r.json()) as { paciente_id: number; link: string; whatsapp: string }

    const p = (
      await db.query<Record<string, unknown>>('select * from paciente where id = $1', [corpo.paciente_id])
    ).rows[0]
    assert.equal(p.email, 'fabio@teste.local', 'e-mail é guardado em minúsculas')
    assert.equal(p.cpf, CPFS.novo, 'CPF só com dígitos')
    assert.equal(p.telefone, '82988887777')
    assert.equal(p.criado_por, IDS.ana)
    assert.ok(p.usuario_id, 'a conta criada pelo convite foi ligada ao cadastro (trigger)')

    const v = await db.query('select * from vinculo where paciente_id = $1 and psicologa_id = $2', [
      corpo.paciente_id,
      IDS.ana,
    ])
    assert.equal(v.rows.length, 1)
    assert.equal((v.rows[0] as { status: string }).status, 'convidado', 'só fica ativo quando o paciente confirmar')

    assert.deepEqual(supabase.linksGerados, [
      { tipo: 'invite', email: 'fabio@teste.local', redirectTo: `${SITE}/definir-senha` },
    ])
    const wa = new URL(corpo.whatsapp)
    assert.equal(wa.host, 'wa.me')
    assert.equal(wa.pathname, '/5582988887777')
    const texto = wa.searchParams.get('text') ?? ''
    assert.match(texto, /Olá, Fábio! Aqui é Ana Teste\./)
    assert.ok(texto.includes(corpo.link), 'a mensagem leva o link')
    const link = new URL(corpo.link)
    assert.equal(`${link.origin}${link.pathname}`, `${SITE}/entrar`, 'o link vai para o app, não direto ao Supabase')
    assert.equal(link.searchParams.get('tipo'), 'invite')
    assert.match(link.searchParams.get('token') ?? '', /^hash-invite-/)
    await fechar(db)
  })

  test('mesmo CPF duas vezes com a mesma psicóloga: 409 e nada duplicado', async () => {
    const { db, convidar } = await montar()
    assert.equal((await convidar(post(NOVO, IDS.ana))).status, 201)
    const r = await convidar(post({ ...NOVO, email: 'outro@teste.local' }, IDS.ana))
    assert.equal(r.status, 409)
    const { erro } = (await r.json()) as { erro: string }
    assert.match(erro, /ainda não confirmou/, 'cadastro pendente: diz como refazer')
    const n = await db.query<{ n: number }>(`select count(*)::int n from paciente where cpf = $1`, [CPFS.novo])
    assert.equal(n.rows[0].n, 1)
    await fechar(db)
  })

  test('paciente que já tem conta (de outra psicóloga): link para definir a senha e liga à conta existente', async () => {
    const { db, convidar, supabase } = await montar()
    // A Bia cadastra a Carla, que já é paciente da Ana e já tem conta.
    const r = await convidar(
      post({ nome: 'Carla Teste', cpf: CPFS.carla, telefone: '82911112222', email: 'carla@teste.local' }, IDS.bia),
    )
    assert.equal(r.status, 201)
    const { paciente_id } = (await r.json()) as { paciente_id: number }
    const p = await db.query<{ usuario_id: string }>('select usuario_id from paciente where id = $1', [paciente_id])
    assert.equal(p.rows[0].usuario_id, IDS.carla)
    assert.deepEqual(
      supabase.linksGerados.map((l) => l.tipo),
      ['recovery'],
      'o convite falha (conta já existe) e cai no link de definir a senha',
    )
    await fechar(db)
  })
})

describe('reenviar-acesso', () => {
  const pedir = async (quem: string | undefined, corpo: unknown) => {
    const ctx = await montar()
    const r = await ctx.reenviar(post(corpo, quem))
    return { ...ctx, r }
  }

  test('sem login: 401', async () => {
    const { db, r } = await pedir(undefined, { paciente_id: 1 })
    assert.equal(r.status, 401)
    await fechar(db)
  })

  test('paciente não gera link: 403', async () => {
    const { db, r } = await pedir(IDS.carla, { paciente_id: 1 })
    assert.equal(r.status, 403)
    await fechar(db)
  })

  test('id inválido: 400', async () => {
    const { db, r } = await pedir(IDS.ana, { paciente_id: 'abc' })
    assert.equal(r.status, 400)
    await fechar(db)
  })

  test('paciente de outra psicóloga: 404, sem gerar link', async () => {
    const ctx = await montar()
    const r = await ctx.reenviar(post({ paciente_id: ctx.mock.pacientes.carla }, IDS.bia))
    assert.equal(r.status, 404)
    assert.equal(ctx.supabase.linksGerados.length, 0)
    await fechar(ctx.db)
  })

  test('paciente com conta: link de recuperação para /definir-senha + WhatsApp', async () => {
    const ctx = await montar()
    const r = await ctx.reenviar(post({ paciente_id: ctx.mock.pacientes.carla }, IDS.ana))
    assert.equal(r.status, 200)
    const corpo = (await r.json()) as { link: string; whatsapp: string }
    assert.deepEqual(ctx.supabase.linksGerados, [
      { tipo: 'recovery', email: 'carla@teste.local', redirectTo: `${SITE}/definir-senha` },
    ])
    assert.ok(corpo.whatsapp.startsWith('https://wa.me/5582911112222?text='))
    const link = new URL(corpo.link)
    assert.equal(`${link.origin}${link.pathname}`, `${SITE}/entrar`)
    assert.equal(link.searchParams.get('tipo'), 'recovery')
    await fechar(ctx.db)
  })

  test('paciente ainda sem conta: cria convite e liga a conta ao cadastro', async () => {
    const ctx = await montar()
    const r = await ctx.reenviar(post({ paciente_id: ctx.mock.pacientes.davi }, IDS.ana))
    assert.equal(r.status, 200)
    assert.deepEqual(
      ctx.supabase.linksGerados.map((l) => l.tipo),
      ['invite'],
    )
    const p = await ctx.db.query<{ usuario_id: string | null }>('select usuario_id from paciente where id = $1', [
      ctx.mock.pacientes.davi,
    ])
    assert.ok(p.rows[0].usuario_id)
    await fechar(ctx.db)
  })
})
