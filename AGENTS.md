# AGENTS.md: guia para agentes de código (Cursor, Claude Code etc.)

> Atualizado em 2026-12-07. Mantenha este arquivo em dia ao fim de cada entrega: ele é o
> "ponto de retomada" do projeto para qualquer agente.

As regras completas do produto estão em **[CLAUDE.md](CLAUDE.md)**. Leia antes de mudar qualquer
coisa. A configuração manual (painel, segredos, Cloudflare) está no **[README.md](README.md)**.
Este arquivo resume **onde o projeto está** e **como trabalhar nele**.

## O que é

PWA (site instalável) entre a psicóloga e a paciente para o que acontece entre as sessões:
atividades, respostas e lembretes por push. O teste inicial tem uma psicóloga (Vilma, cofundadora)
e, primeiro, o próprio desenvolvedor como paciente de teste. Depois entra uma paciente real
(provavelmente iPhone). Custo zero. Os dados são de saúde mental (LGPD).

- **Site:** https://entremeio.rrcv2.workers.dev (Cloudflare Workers, deploy automático a cada push na `main`)
- **Supabase:** projeto "Psyhelper" (ref `yilbyjfgkbfciaplkijj`), região us-east-1
- **Repositório:** github.com/RafaelRaios/Entremeio
- **Nome provisório:** `psico-app` (em `web/src/config.ts`). O candidato é "Alinhavo"; quem decide são os humanos.

## Stack

| Parte | Tecnologia |
|---|---|
| Banco | Postgres (Supabase) + RLS em todas as tabelas; lógica em funções SQL/RPC |
| Login | Supabase Auth (e-mail e senha; convite e recuperação por link) |
| Funções de servidor | Supabase Edge Functions (Deno/TypeScript) em `supabase/functions/` |
| Agendamento | `pg_cron` + `pg_net` chamam `enviar-lembretes` a cada 5 min (URL e segredo no Vault) |
| Front-end | Vite + React + TypeScript + Tailwind v4 + React Router, em `web/` |
| PWA | vite-plugin-pwa (`injectManifest`); service worker em `web/src/sw.ts` |
| Testes | `testes/`: Node `node:test` + PGlite (Postgres em WASM, sem Docker) |
| CI | `.github/workflows/migracoes.yml`: testes → `db push` → `functions deploy` |

## Estado atual (o que já funciona)

**Publicado e testado em produção:**
- Login com escolha "Sou paciente / Sou psicóloga" (`/login`), "Esqueci minha senha" e `/definir-senha`.
- Papéis via `meu_perfil()`: a psicóloga vai para `/p`, a paciente para `/`; uma conta sem perfil vai para `/sem-acesso`.
- A psicóloga cadastra a paciente (`/p/pacientes/novo`) pela function `convidar-paciente` e envia o link pelo WhatsApp ou copiando.
- Página do paciente (`/p/pacientes/:id`) com "Gerar novo link de acesso" (function `reenviar-acesso`).
- Termo de consentimento da paciente (texto em `web/src/textos/termoConsentimento.ts`, **provisório**: a psicóloga revisa).
- O PWA se atualiza sozinho (skipWaiting + checagem ao voltar para a tela).
- O perfil de psicóloga da Vilma está criado; ela ainda precisa criar a senha via "Esqueci minha senha".

**Publicado em 2026-12-07, ainda não ensaiado com contas reais:**
- Atividades: tipo `lembrete` (paciente marca fiz/não fiz) ou `texto` (paciente escreve), com link
  opcional e repetição diária ou única. A psicóloga escolhe horários, dias e mensagem das notificações.
- Psicóloga: `/p/pacientes/:id/atividades/nova` e `/p/atividades/:id` (respostas, comentário,
  envios e aberturas em 14 dias, pausar/remover/adicionar horários, encerrar).
- Paciente: `/` (lista do dia), `/a/:id` (responder e histórico), `/configuracoes` (ativar lembretes, sair).
- Push: o service worker mostra a notificação e, ao tocar, abre `/a/:id?envio=N`, que marca a abertura.

**Pendências de configuração (humanas, uma vez só):** veja o README, seção "Lembretes por push".
1. `supabase secrets set VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_SUBJECT CRON_SECRET`. As chaves
   já foram geradas e estão no `ignorar.txt` local, que não vai para o Git.
2. Na Cloudflare, adicionar `VITE_VAPID_PUBLIC_KEY` nas variáveis de **build** e montar o site de novo.
3. No SQL Editor, rodar `vault.create_secret(...)` para `url_enviar_lembretes` e `cron_secret`.
4. Verificar o envio de push de verdade num iPhone (a lib `npm:web-push` ainda não foi testada no Edge Runtime).

## Próximos passos (em ordem)

1. Ensaio real: a Vilma cria a senha, cadastra o desenvolvedor como paciente e passa uma atividade com horário.
2. Concluir as pendências de push acima e confirmar que a notificação chega e que `aberto_em` é preenchido.
3. Fase 3 do CLAUDE.md: formulário do **diário do sono** (o tipo `diario_sono` e o modelo id=1 já
   existem; falta a tela dinâmica a partir de `modelo_atividade.campos` e a tabela de 14 dias).
4. Fase 5: estados offline, `docs/revisao-seguranca.md` e guias para a psicóloga e para a paciente.

## Como trabalhar aqui (obrigatório)

- **Banco:** nunca edite uma migração existente. Crie uma nova com `npx supabase migration new nome`.
  Toda tabela nova tem RLS e policies. Funções `security definer` precisam de
  `revoke execute ... from public, anon` (o Postgres libera para PUBLIC por padrão).
- **Testes:** `cd testes; npm install; npm test`. Toda migração ou function nova ganha testes em
  `testes/banco/` ou `testes/funcoes/`. A CI bloqueia o deploy se algum falhar. As migrações com
  `pg_cron` ficam fora do banco de teste (lista `SO_NO_SUPABASE` em `testes/lib/banco.ts`).
- **Edge Functions:** a lógica fica em `handler.ts`, que recebe as dependências (clientes Supabase,
  envio de push, relógio). O `index.ts` só liga ao runtime. Utilitários em `_compartilhado/`
  (pastas com `_` não são publicadas). Para checar os tipos:
  `npx deno check --node-modules-dir=none supabase/functions/<nome>/index.ts`.
- **Front-end:** `cd web; npm install; npm run dev`. Antes de commitar, rode `npm run build` e `npm run lint`.
  O `web/.env` local aponta para o Supabase de **produção**: cuidado ao testar.
- **Segredos:** o front só recebe `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_VAPID_PUBLIC_KEY`.
  A `service_role`, a chave VAPID privada, o `CRON_SECRET` e os tokens ficam fora do Git.
- **Dados sensíveis:** nada clínico em localStorage, nada de analytics, nada de dado pessoal em log,
  e o texto do push deve ser genérico (aparece na tela bloqueada).
- **Texto da interface em pt-BR,** mobile-first, botões grandes, labels em todos os campos.
- **Ambiente do desenvolvedor:** Windows + PowerShell. Comandos de README devem funcionar no PowerShell.
- **Commits pequenos,** um por passo. Push na `main` publica o site e o backend.

## Mapa rápido de arquivos

```
supabase/migrations/            esquema, RLS e RPCs (em ordem de data)
supabase/functions/
  _compartilhado/               http.ts (CORS, resposta, tipos), servir.ts (liga ao Deno)
  convidar-paciente/            cadastro de paciente + link de 1º acesso
  reenviar-acesso/              novo link de acesso
  enviar-lembretes/             push dos lembretes devidos (chamada pelo pg_cron)
testes/lib/                     banco.ts (PGlite + Supabase simulado), dados.ts (mock), supabaseSimulado.ts
testes/banco/, testes/funcoes/  testes automatizados
web/src/lib/                    supabase, sessao (perfil/papéis), atividades, pacientes, push, formatos
web/src/pages/                  Login, EscolherAcesso, DefinirSenha, Inicio (paciente), paciente/, psicologa/
web/src/sw.ts                   service worker (cache, atualização, push, clique)
```
