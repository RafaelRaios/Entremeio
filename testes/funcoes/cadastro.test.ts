// Confirmação do cadastro pelo paciente: o vínculo nasce 'convidado' e só
// fica 'ativo' quando o paciente confirma; ele pode recusar e a psicóloga
// pode cancelar um cadastro ainda não confirmado.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { criarHandler as criarConvidar } from '../../supabase/functions/convidar-paciente/handler.ts'
import type { Banco } from '../lib/banco.ts'
import { consultar, criarBanco, esperarErro, usuario } from '../lib/banco.ts'
import { IDS, popular } from '../lib/dados.ts'
import { criarSupabaseSimulado, tokenDe } from '../lib/supabaseSimulado.ts'

const ana = usuario(IDS.ana)
const bia = usuario(IDS.bia)

/** A Ana cadastra o Fábio pela função real; devolve o id do cadastro e da conta dele. */
async function cenario(): Promise<{ db: Banco; pacienteId: number; fabio: ReturnType<typeof usuario> }> {
  const db = await criarBanco()
  await popular(db)
  const supabase = criarSupabaseSimulado(db)
  const convidar = criarConvidar({ admin: supabase.admin, clienteDoUsuario: supabase.clienteDoUsuario, siteUrl: 'https://app.teste' })
  const r = await convidar(
    new Request('https://funcao.teste', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: tokenDe(IDS.ana) },
      body: JSON.stringify({ nome: 'Fábio Novo', cpf: '862.883.667-57', telefone: '82988887777', email: 'fabio@teste.local' }),
    }),
  )
  assert.equal(r.status, 201)
  const { paciente_id } = (await r.json()) as { paciente_id: number }
  const conta = await db.query<{ usuario_id: string }>('select usuario_id from paciente where id = $1', [paciente_id])
  return { db, pacienteId: paciente_id, fabio: usuario(conta.rows[0].usuario_id) }
}

async function statusDoVinculo(db: Banco, pacienteId: number): Promise<string> {
  return (await db.query<{ status: string }>('select status from vinculo where paciente_id = $1', [pacienteId])).rows[0]
    .status
}

describe('confirmação do cadastro', () => {
  test('o paciente vê quem o cadastrou e com quais dados', async () => {
    const { db, fabio } = await cenario()
    const linhas = await consultar(db, fabio, 'select * from meus_cadastros_pendentes()')
    assert.equal(linhas.length, 1)
    assert.equal(linhas[0].psicologa, 'Ana Teste')
    assert.equal(linhas[0].cpf, '86288366757')
    await db.close()
  })

  test('antes de confirmar, o perfil diz que não consentiu; ao confirmar, o vínculo fica ativo', async () => {
    const { db, pacienteId, fabio } = await cenario()
    const antes = await consultar<{ p: { consentiu: boolean } }>(db, fabio, 'select meu_perfil() p')
    assert.equal(antes[0].p.consentiu, false)
    assert.equal(await statusDoVinculo(db, pacienteId), 'convidado')

    await consultar(db, fabio, 'select registrar_consentimento()')
    assert.equal(await statusDoVinculo(db, pacienteId), 'ativo')
    const depois = await consultar<{ p: { consentiu: boolean } }>(db, fabio, 'select meu_perfil() p')
    assert.equal(depois[0].p.consentiu, true)
    assert.equal((await consultar(db, fabio, 'select * from meus_cadastros_pendentes()')).length, 0)
    await db.close()
  })

  test('o paciente recusa: vínculo encerrado e a conta se desliga do cadastro', async () => {
    const { db, pacienteId, fabio } = await cenario()
    await consultar(db, fabio, 'select recusar_cadastro()')
    assert.equal(await statusDoVinculo(db, pacienteId), 'encerrado')
    const p = await db.query<{ usuario_id: string | null }>('select usuario_id from paciente where id = $1', [pacienteId])
    assert.equal(p.rows[0].usuario_id, null)
    const perfil = await consultar<{ p: { tipo: string } }>(db, fabio, 'select meu_perfil() p')
    assert.equal(perfil[0].p.tipo, 'desconhecido')
    // e a psicóloga vê "recusado" e pode excluir
    await consultar(db, ana, 'select excluir_paciente($1)', [pacienteId])
    assert.equal((await db.query('select 1 from paciente where id = $1', [pacienteId])).rows.length, 0)
    await db.close()
  })

  test('recusar não mexe em cadastro já confirmado', async () => {
    const { db, pacienteId, fabio } = await cenario()
    await consultar(db, fabio, 'select registrar_consentimento()')
    await consultar(db, fabio, 'select recusar_cadastro()')
    assert.equal(await statusDoVinculo(db, pacienteId), 'ativo')
    await db.close()
  })

  test('a psicóloga cancela um cadastro pendente, com as atividades preparadas, e pode refazer', async () => {
    const { db, pacienteId } = await cenario()
    const vinculo = (await db.query<{ id: number }>('select id from vinculo where paciente_id = $1', [pacienteId])).rows[0].id
    await consultar(db, ana, `select criar_atividade($1, 'lembrete', 'Telas', null, null, 'diaria', '[{"hora":"21:00","mensagem":"Hora de desligar as telas"}]'::jsonb)`, [vinculo])

    await consultar(db, ana, 'select excluir_paciente($1)', [pacienteId])
    assert.equal((await db.query('select 1 from paciente where id = $1', [pacienteId])).rows.length, 0)
    assert.equal((await db.query('select 1 from vinculo where id = $1', [vinculo])).rows.length, 0)
    assert.equal((await db.query('select 1 from atividade where vinculo_id = $1', [vinculo])).rows.length, 0)
    await db.close()
  })

  test('não exclui cadastro confirmado e em andamento', async () => {
    const { db, pacienteId, fabio } = await cenario()
    await consultar(db, fabio, 'select registrar_consentimento()')
    assert.match(await esperarErro(db, ana, 'select excluir_paciente($1)', [pacienteId]), /Encerre o acompanhamento/)
    await db.close()
  })

  test('outra psicóloga não cancela o cadastro', async () => {
    const { db, pacienteId } = await cenario()
    assert.match(await esperarErro(db, bia, 'select excluir_paciente($1)', [pacienteId]), /não encontrado/)
    assert.equal((await db.query('select 1 from paciente where id = $1', [pacienteId])).rows.length, 1)
    await db.close()
  })
})
