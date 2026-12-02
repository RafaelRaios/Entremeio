# App psicóloga ↔ paciente

O banco e as funções do servidor são publicados automaticamente. Nunca edite tabelas pelo painel do Supabase: toda mudança vira um arquivo em `supabase/`, e o GitHub aplica.

## Configuração (uma vez só)

1. **Crie um repositório no GitHub** e suba esta pasta.
2. **No Supabase, pegue três valores:**
   - **Project ID:** em Project Settings → General (é o "Reference ID").
   - **Senha do banco:** a que você definiu ao criar o projeto. Se esqueceu, dá para trocar em Project Settings → Database.
   - **Access token:** em Account → Access Tokens → Generate new token.
3. **No GitHub, vá em Settings → Secrets and variables → Actions** e crie:
   - `SUPABASE_PROJECT_ID`
   - `SUPABASE_DB_PASSWORD`
   - `SUPABASE_ACCESS_TOKEN`
4. **Dispare o primeiro deploy:** dê push na `main`, ou rode o workflow manualmente na aba Actions.

> Nunca coloque esses valores no código. No site, vão só a URL do projeto e a chave **publishable/anon**. A segurança vem do RLS, que está nas migrações.

## Configuração do login (uma vez só, no painel)

1. **Feche o cadastro público:** em Authentication → Sign In / Providers → Email, desligue **"Allow new users to sign up"**. Assim só entra quem foi convidado.
2. **Informe o endereço do site** para os links de convite:
   - em Authentication → URL Configuration, preencha **Site URL** com o endereço do site e adicione `https://SEU-SITE/definir-senha` em **Redirect URLs**;
   - no terminal, rode `npx supabase secrets set SITE_URL=https://SEU-SITE --project-ref SEU_PROJECT_ID`.
3. **Crie a conta da psicóloga:**
   - em Authentication → Users → Add user, coloque o e-mail e uma senha;
   - copie o **User UID** que aparece;
   - em SQL Editor, rode:
     ```sql
     insert into psicologa (id, nome, crp, cpf)
     values ('UID-COPIADO', 'Nome da Psicóloga', '15/00000', '00000000000');
     ```
   - Essa é a única inserção manual. Ela é dado, não estrutura.

## Site (front-end em `web/`)

### Rodar no computador

```powershell
cd web
Copy-Item .env.example .env   # só se ainda não existir
notepad .env                  # preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

No `.env` vão só valores públicos: a URL do projeto (Project Settings → API → Project URL) e a chave **publishable/anon**. A `service_role` nunca entra aí.

> Dica no Windows: para criar um arquivo que começa com ponto, use o comando acima ou, no VS Code, *File → New File* e salve como `.env` dentro de `web/`.

### Publicar na Cloudflare (Workers, gratuito)

O site é publicado como um Worker de arquivos estáticos. Toda a configuração fica em `wrangler.jsonc`, na raiz: ele mesmo roda o build de `web/` e publica só `web/dist`.

1. Em [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → projeto `entremeio` → **Settings → Build**:
   - **Root directory:** vazio (raiz do repositório)
   - **Build command:** vazio
   - **Deploy command:** `npx wrangler deploy`
   - **Branch:** `main`
2. Ainda em **Settings → Build → Variables and secrets** (são variáveis **de build**, porque o Vite as embute no site), crie:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_VAPID_PUBLIC_KEY` (pode ficar vazio até a fase dos lembretes)
   - `NODE_VERSION` = `22` (ou mais novo)
3. Cada push na `main` publica de novo sozinho. O endereço é `https://entremeio.<sua-conta>.workers.dev`: use-o como **Site URL** na configuração do login (abaixo).

No log do build deve aparecer `[custom build]` e `Read 12 files from the assets directory …/web/dist`.

`not_found_handling: "single-page-application"` faz rotas como `/login` abrirem o app, e `web/public/_headers` adiciona cabeçalhos de segurança.

### Instalar no iPhone

Abra o site no **Safari** → botão **Compartilhar** → **Adicionar à Tela de Início** → abra pelo ícone.

## Fluxo de cadastro de paciente

1. A psicóloga, logada, chama a função `convidar-paciente` com `{ nome, cpf, telefone, email }`.
2. A função valida os dados (inclusive o CPF), cria o paciente e o vínculo e gera um **link de primeiro acesso**.
3. Ela devolve um link `wa.me` com a mensagem pronta: a psicóloga toca e envia pelo WhatsApp dela.
4. O paciente abre o link, cai em `/definir-senha` e escolhe a senha. A partir daí entra com e-mail e senha.

Nenhuma senha provisória trafega: o link substitui a senha temporária e expira.

**Envio por e-mail:** o servidor de e-mail padrão do Supabase só envia para membros da equipe do projeto. Para mandar convites por e-mail, configure um SMTP gratuito (Brevo ou Resend) em Authentication → SMTP Settings e troque `generateLink` por `inviteUserByEmail` na função.

## Para mudar o banco depois

```bash
npx supabase migration new nome_da_mudanca
# edite o arquivo criado em supabase/migrations/
git add . && git commit -m "banco: nome_da_mudanca" && git push
```

Nunca edite uma migração que já foi aplicada: crie uma nova.

## Estrutura

```
supabase/
  config.jsonc
  migrations/
    20261201120000_esquema_inicial.sql     tabelas + RLS + "Diário do sono"
    20261201130000_cadastro_paciente.sql   CPF, unicidade por psicóloga, meu_perfil()
  functions/
    convidar-paciente/index.ts             cadastro + link de primeiro acesso
.github/workflows/migracoes.yml            deploy automático (banco + funções)
web/                                       site (Vite + React + PWA), publicado na Cloudflare (Workers)
  src/config.ts                            nome do app (trocar aqui)
  .env.example                             variáveis públicas do site
```
