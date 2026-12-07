// Banco de testes: um Postgres de verdade (PGlite, roda dentro do Node, sem Docker)
// com um "Supabase de mentira" por baixo: schema auth, auth.uid(), papéis anon /
// authenticated / service_role e as mesmas permissões padrão do Supabase.
// Em cima disso aplicamos as migrações reais de supabase/migrations, na ordem.

import { PGlite } from '@electric-sql/pglite'
import type { Transaction } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const PASTA_MIGRACOES = join(import.meta.dirname, '..', '..', 'supabase', 'migrations')

// O mínimo do Supabase de que as migrações e as policies dependem.
const SUPABASE_SIMULADO = `
create schema if not exists extensions;
create schema if not exists auth;

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create table auth.users (
    id                  uuid primary key default gen_random_uuid(),
    email               text unique,
    encrypted_password  text not null default '',
    email_confirmed_at  timestamptz,
    last_sign_in_at     timestamptz,
    raw_user_meta_data  jsonb not null default '{}'::jsonb,
    created_at          timestamptz not null default now()
);

-- Igual ao Supabase: o id do usuário vem do JWT da requisição.
create function auth.uid() returns uuid
language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

grant usage on schema auth, extensions, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant all on auth.users to service_role;

-- Permissões padrão dos projetos Supabase novos (as do nosso projeto de
-- produção): tabelas criadas em public NÃO dão leitura nem escrita às roles da
-- API; cada migração precisa dar GRANT explícito. Sequências: nada. Funções:
-- só o EXECUTE padrão do Postgres para PUBLIC.
alter default privileges in schema public grant truncate, references, trigger on tables to anon, authenticated, service_role;
`

// Migrações que dependem de extensões só disponíveis no Supabase real
// (pg_cron, pg_net, Vault). Não alteram tabelas; só agendam tarefas.
const SO_NO_SUPABASE = ['_agendamento_lembretes']

export type Banco = PGlite

export async function criarBanco(): Promise<Banco> {
  const db = new PGlite({ extensions: { btree_gist } })
  await db.exec(SUPABASE_SIMULADO)

  const migracoes = readdirSync(PASTA_MIGRACOES)
    .filter((f) => f.endsWith('.sql') && !SO_NO_SUPABASE.some((trecho) => f.includes(trecho)))
    .sort()
  for (const arquivo of migracoes) {
    const sql = readFileSync(join(PASTA_MIGRACOES, arquivo), 'utf8')
    try {
      await db.exec(sql)
    } catch (e) {
      throw new Error(`Falha ao aplicar a migração ${arquivo}: ${(e as Error).message}`)
    }
    // Algumas migrações mudam o search_path da sessão; volta ao padrão.
    await db.exec('reset search_path;')
  }
  return db
}

/** Quem está fazendo a requisição, como o Supabase vê. */
export type Papel = { tipo: 'anon' } | { tipo: 'usuario'; id: string } | { tipo: 'servidor' }

export const ANON: Papel = { tipo: 'anon' }
export const SERVIDOR: Papel = { tipo: 'servidor' }
export const usuario = (id: string): Papel => ({ tipo: 'usuario', id })

/**
 * Roda `fn` numa transação com o papel e o JWT de quem chama, como o PostgREST faz.
 * O RLS vale de verdade aqui dentro.
 */
export async function como<T>(db: Banco, papel: Papel, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const role = papel.tipo === 'anon' ? 'anon' : papel.tipo === 'servidor' ? 'service_role' : 'authenticated'
    await tx.exec(`set local role ${role}`)
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [
      papel.tipo === 'usuario' ? papel.id : '',
    ])
    return fn(tx)
  })
}

/** Atalho: uma consulta só, com o papel dado. Devolve as linhas. */
export async function consultar<T = Record<string, unknown>>(
  db: Banco,
  papel: Papel,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return como(db, papel, async (tx) => (await tx.query<T>(sql, params)).rows)
}

/** Espera que a consulta falhe; devolve a mensagem de erro do Postgres. */
export async function esperarErro(db: Banco, papel: Papel, sql: string, params: unknown[] = []): Promise<string> {
  try {
    await consultar(db, papel, sql, params)
  } catch (e) {
    return (e as Error).message
  }
  throw new Error(`Era esperado erro, mas a consulta funcionou: ${sql}`)
}
