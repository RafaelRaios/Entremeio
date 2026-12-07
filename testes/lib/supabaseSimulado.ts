// Supabase simulado para testar as Edge Functions sem rede e sem Docker.
//
// Implementa só o pedaço do supabase-js que as functions usam:
//   - auth.getUser()                         (pelo token "Bearer teste-<uuid>")
//   - auth.admin.generateLink()              (invite / magiclink / recovery)
//   - from(t).select(...) / insert / update / delete, com .eq() .limit()
//     .single() .maybeSingle(), incluindo um nível de embed "alias:fk ( cols )".
// Cada consulta vira SQL e roda no PGlite com o papel certo, então o RLS das
// migrações reais vale também aqui.

import type { Banco, Papel } from './banco.ts'
import { como, SERVIDOR, usuario } from './banco.ts'

export const tokenDe = (usuarioId: string) => `Bearer teste-${usuarioId}`

type Erro = { code?: string; message: string }
type Resultado = { data: unknown; error: Erro | null }

const IDENT = /^[a-z_][a-z0-9_]*$/
function ident(nome: string): string {
  if (!IDENT.test(nome)) throw new Error(`Identificador não suportado no simulador: ${nome}`)
  return `"${nome}"`
}

/** "id, nome, paciente:paciente_id ( id, nome )" -> colunas + embeds. */
function lerSelecao(selecao: string) {
  const colunas: string[] = []
  const embeds: { alias: string; fk: string; colunas: string[] }[] = []
  const re = /(\w+):(\w+)\s*\(([^)]*)\)|(\w+)/g
  for (const m of selecao.matchAll(re)) {
    if (m[1]) embeds.push({ alias: m[1], fk: m[2], colunas: m[3].split(',').map((c) => c.trim()).filter(Boolean) })
    else colunas.push(m[4])
  }
  return { colunas, embeds }
}

class Consulta implements PromiseLike<Resultado> {
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private selecao: string | null = null
  private valores: Record<string, unknown> | null = null
  private filtros: [string, unknown][] = []
  private limite: number | null = null
  private modo: 'lista' | 'single' | 'maybeSingle' = 'lista'
  private db: Banco
  private papel: Papel
  private tabela: string

  constructor(db: Banco, papel: Papel, tabela: string) {
    this.db = db
    this.papel = papel
    this.tabela = tabela
  }

  select(colunas = '*') {
    this.selecao = colunas
    return this
  }
  insert(valores: Record<string, unknown>) {
    this.op = 'insert'
    this.valores = valores
    return this
  }
  update(valores: Record<string, unknown>) {
    this.op = 'update'
    this.valores = valores
    return this
  }
  delete() {
    this.op = 'delete'
    return this
  }
  eq(coluna: string, valor: unknown) {
    this.filtros.push([coluna, valor])
    return this
  }
  limit(n: number) {
    this.limite = n
    return this
  }
  single() {
    this.modo = 'single'
    return this
  }
  maybeSingle() {
    this.modo = 'maybeSingle'
    return this
  }

  private montarSql(): { sql: string; params: unknown[] } {
    const params: unknown[] = []
    const p = (v: unknown) => {
      params.push(v)
      return `$${params.length}`
    }
    const tabela = `public.${ident(this.tabela)}`
    const onde = this.filtros.length ? ` where ${this.filtros.map(([c, v]) => `t.${ident(c)} = ${p(v)}`).join(' and ')}` : ''

    let retorno = ''
    if (this.selecao !== null) {
      const { colunas, embeds } = lerSelecao(this.selecao)
      const partes = colunas.map((c) => (c === '*' ? 't.*' : `t.${ident(c)}`))
      for (const e of embeds) {
        // paciente_id -> tabela paciente (convenção do esquema)
        const alvo = e.fk.replace(/_id$/, '')
        partes.push(
          `(select row_to_json(x) from (select ${e.colunas.map(ident).join(', ')} from public.${ident(alvo)} ` +
            `where id = t.${ident(e.fk)}) x) as ${ident(e.alias)}`,
        )
      }
      retorno = partes.join(', ')
    }

    switch (this.op) {
      case 'select': {
        const limite = this.limite !== null ? ` limit ${Number(this.limite)}` : ''
        return { sql: `select ${retorno || 't.*'} from ${tabela} t${onde}${limite}`, params }
      }
      case 'insert': {
        const cols = Object.keys(this.valores!)
        const vals = cols.map((c) => p(this.valores![c]))
        const ret = retorno ? ` returning ${retorno}` : ''
        return { sql: `insert into ${tabela} as t (${cols.map(ident).join(', ')}) values (${vals.join(', ')})${ret}`, params }
      }
      case 'update': {
        const sets = Object.keys(this.valores!).map((c) => `${ident(c)} = ${p(this.valores![c])}`)
        const ret = retorno ? ` returning ${retorno}` : ''
        return { sql: `update ${tabela} as t set ${sets.join(', ')}${onde}${ret}`, params }
      }
      case 'delete':
        return { sql: `delete from ${tabela} as t${onde}`, params }
    }
  }

  private async executar(): Promise<Resultado> {
    const { sql, params } = this.montarSql()
    let linhas: unknown[]
    try {
      linhas = await como(this.db, this.papel, async (tx) => (await tx.query(sql, params)).rows)
    } catch (e) {
      const erro = e as { code?: string; message: string }
      return { data: null, error: { code: erro.code, message: erro.message } }
    }
    if (this.modo === 'lista') return { data: this.selecao === null && this.op !== 'select' ? null : linhas, error: null }
    if (linhas.length > 1) return { data: null, error: { code: 'PGRST116', message: 'Mais de uma linha' } }
    if (linhas.length === 0) {
      return this.modo === 'single'
        ? { data: null, error: { code: 'PGRST116', message: 'Nenhuma linha' } }
        : { data: null, error: null }
    }
    return { data: linhas[0], error: null }
  }

  then<A = Resultado, B = never>(
    ok?: ((v: Resultado) => A | PromiseLike<A>) | null,
    falha?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return this.executar().then(ok, falha)
  }
}

/** supabase.rpc(nome, { arg: valor }) -> select * from nome(arg => valor) */
async function chamarRpc(db: Banco, papel: Papel, nome: string, args: Record<string, unknown>): Promise<Resultado> {
  const chaves = Object.keys(args)
  const sql = `select * from public.${ident(nome)}(${chaves.map((c, i) => `${ident(c)} => $${i + 1}`).join(', ')})`
  try {
    const linhas = await como(db, papel, async (tx) => (await tx.query(sql, chaves.map((c) => args[c]))).rows)
    return { data: linhas, error: null }
  } catch (e) {
    const erro = e as { code?: string; message: string }
    return { data: null, error: { code: erro.code, message: erro.message } }
  }
}

export type LinkGerado ={ tipo: string; email: string; redirectTo: string }

/** Supabase simulado: guarda os links gerados para os testes conferirem. */
export function criarSupabaseSimulado(db: Banco) {
  const linksGerados: LinkGerado[] = []

  const buscarUsuarioPorEmail = async (email: string) =>
    (await db.query<{ id: string }>('select id from auth.users where lower(email) = lower($1)', [email])).rows[0] ?? null

  const admin = {
    from: (tabela: string) => new Consulta(db, SERVIDOR, tabela),
    rpc: (nome: string, args: Record<string, unknown> = {}) => chamarRpc(db, SERVIDOR, nome, args),
    auth: {
      admin: {
        async generateLink(opcoes: {
          type: 'invite' | 'magiclink' | 'recovery'
          email: string
          options?: { redirectTo?: string; data?: Record<string, unknown> }
        }) {
          const existente = await buscarUsuarioPorEmail(opcoes.email)
          let id: string
          if (opcoes.type === 'invite') {
            if (existente) {
              return { data: null, error: { message: 'A user with this email address has already been registered' } }
            }
            // Cria a conta como o Supabase Auth faz (dispara o trigger de ligação).
            id = (
              await db.query<{ id: string }>(
                'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
                [opcoes.email, JSON.stringify(opcoes.options?.data ?? {})],
              )
            ).rows[0].id
          } else {
            if (!existente) return { data: null, error: { message: 'User not found' } }
            id = existente.id
          }
          const redirectTo = opcoes.options?.redirectTo ?? ''
          linksGerados.push({ tipo: opcoes.type, email: opcoes.email, redirectTo })
          return {
            data: {
              user: { id, email: opcoes.email },
              properties: {
                action_link: `https://simulado.supabase.co/auth/v1/verify?type=${opcoes.type}&redirect_to=${encodeURIComponent(redirectTo)}`,
                hashed_token: `hash-${opcoes.type}-${id}`,
              },
            },
            error: null,
          }
        },
      },
    },
  }

  const clienteDoUsuario = (authorization: string) => {
    const id = /^Bearer teste-([0-9a-f-]{36})$/.exec(authorization)?.[1] ?? null
    const papel: Papel = id ? usuario(id) : { tipo: 'anon' }
    return {
      from: (tabela: string) => new Consulta(db, papel, tabela),
      auth: {
        async getUser() {
          if (!id) return { data: { user: null }, error: { message: 'Sem token' } }
          const r = await db.query<{ id: string; email: string }>('select id, email from auth.users where id = $1', [id])
          return { data: { user: r.rows[0] ?? null }, error: null }
        },
      },
    }
  }

  return {
    // O simulador cobre só o que as functions usam; o cast evita reimplementar todo o tipo.
    admin: admin as never,
    clienteDoUsuario: clienteDoUsuario as never,
    linksGerados,
  }
}
