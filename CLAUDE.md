# CLAUDE.md – Versão inicial funcional (MVP)

Este arquivo diz ao Claude Code o que construir neste repositório e como. Leia tudo antes de começar e siga as fases na ordem.

---

## 1. Contexto do produto

**O que é:** um canal organizado entre psicóloga e paciente para o que acontece **entre as sessões**: tarefas, registros, lembretes. Hoje tudo isso é feito por WhatsApp e papel.

**Teste inicial (é para isso que serve o MVP):**
- **Quem participa:** uma psicóloga (a cofundadora) e **uma paciente real**, que provavelmente usa iPhone.
- **O que testamos:** **lembretes de higiene do sono** por notificação push mais um **diário do sono** que a paciente preenche e a psicóloga acompanha.
- **Métricas:** a paciente abre as notificações? Preenche o diário? A psicóloga usa o que vê?

**Restrições:**
- **Custo zero.** Nada de serviço pago, loja de app ou SMS/WhatsApp API.
- **App web instalável (PWA), não nativo.** No iPhone, um app nativo exigiria a conta Apple de US$ 99/ano.
- **Dados de saúde mental são dados sensíveis (LGPD).** Segurança e sigilo vêm antes de conveniência.
- **Fluxo real desde o início, sem contas "preset".** A paciente do teste não pode perder dados quando o app evoluir.

**Nome:** provisório (`psico-app`). O candidato é "Alinhavo". Deixe o nome numa constante única (`src/config.ts`), para trocar em um lugar só.

---

## 2. O que já existe (não refazer)

```
supabase/
  config.jsonc
  migrations/
    20261201120000_esquema_inicial.sql     # todas as tabelas + RLS + modelo "Diário do sono"
    20261201130000_cadastro_paciente.sql   # CPF, unicidade por psicóloga, RPC meu_perfil()
  functions/
    convidar-paciente/index.ts             # cadastra paciente + vínculo, gera link de 1º acesso + link wa.me
.github/workflows/migracoes.yml            # push na main -> supabase db push + functions deploy
README.md                                  # configuração manual (secrets, painel)
```

**Tabelas:** psicologa, paciente, vinculo, disponibilidade, bloqueio, sessao, evolucao, modelo_atividade, atividade, entrega, anexo, lembrete, inscricao_push, envio_notificacao.

**Pontos-chave do modelo:**
- `psicologa.id` = `auth.users.id`. O perfil de psicóloga é criado só pelo admin (RLS impede o insert pelo cliente).
- **Paciente:** `paciente.usuario_id` → `auth.users.id`, preenchido por um trigger quando a conta com o mesmo e-mail é criada. Uma conta de paciente pode ter várias linhas em `paciente`, uma por psicóloga.
- **Vínculo:** tudo o que é clínico pendura em `vinculo` (psicóloga + paciente).
- **Diário do sono:** `modelo_atividade` id=1 é o modelo de sistema "Diário do sono" (`tipo='registro_diario'`). As perguntas estão em `campos` (JSON: `chave`, `rotulo`, `tipo` ∈ hora|numero|escala|sim_nao|texto, `min`/`max` opcionais).
- **Tipo de usuário:** `meu_perfil()` retorna `{tipo: 'psicologa'|'paciente'|'desconhecido', nome}`.
- **Convite:** a Edge Function `convidar-paciente` recebe `{nome, cpf, telefone, email}` (com o JWT da psicóloga) e retorna `{paciente_id, link, whatsapp}`.

---

## 3. Regras do projeto (obrigatórias)

### Banco
- **Nunca edite uma migração existente.** Toda mudança é uma migração nova: `npx supabase migration new <nome>`.
- **Toda tabela nova tem RLS habilitado e policies explícitas.** Sem policy, ninguém acessa.
- **Ninguém mexe na estrutura pelo painel do Supabase.** Inserções manuais no painel só para dados (ex.: o perfil da psicóloga).
- **Nomes em português, snake_case,** seguindo o padrão das tabelas existentes.

### Segredos
- **O front-end só recebe** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (chave publishable/anon) e `VITE_VAPID_PUBLIC_KEY`.
- **A `service_role`, a chave VAPID privada e qualquer outro segredo** ficam só em `supabase secrets` ou nos secrets do GitHub. Nunca em código, nunca no repositório.
- **Mantenha um `.env.example`** com os nomes das variáveis, sem valores.

### Dados sensíveis
- **Nada de dado clínico em `localStorage`/`sessionStorage`** além da sessão do Supabase.
- **Nada de analytics ou rastreamento de terceiros** (Google Analytics, Hotjar etc.).
- **O texto da notificação push não contém dado clínico.** Use mensagens genéricas ("Hora de desligar as telas"), porque elas aparecem na tela bloqueada.
- **Logs das Edge Functions** não registram respostas do diário nem dados pessoais.

### Código
- **TypeScript estrito.** Texto da interface em pt-BR.
- **Mobile-first:** a paciente usa celular. Botões grandes, fonte legível, visual calmo e sem poluição.
- **Acessibilidade básica:** labels em todos os campos, contraste adequado, foco visível.
- **Mudanças pequenas e testáveis,** com um commit por passo concluído.

---

## 4. Stack do front-end

- **Vite + React + TypeScript**, gerando uma SPA estática na pasta `web/`.
- **React Router** para as rotas.
- **Tailwind CSS** para o visual.
- **@supabase/supabase-js** para login, dados e chamadas às functions.
- **vite-plugin-pwa** com a estratégia `injectManifest`, porque o service worker precisa de handlers próprios de `push` e `notificationclick`.
- **Hospedagem: Cloudflare Pages** (gratuita, permite uso comercial e faz deploy automático a partir do GitHub). Netlify serve como alternativa. Não use o plano Hobby da Vercel, que é só para uso não comercial.
- **Gerar tipos do banco:** `npx supabase gen types typescript --project-id <id> > web/src/lib/database.types.ts`.

---

## 5. Fases de implementação

Faça uma fase por vez. Ao fim de cada uma, confira os critérios de aceite, faça commit e só então siga.

### Fase 0 – Esqueleto e deploy
1. Crie `web/` com Vite + React + TS + Tailwind + React Router + supabase-js.
2. Crie `web/src/lib/supabase.ts` (cliente), `web/src/config.ts` (nome do app etc.) e `.env.example`.
3. Configure o PWA: `manifest.webmanifest` (nome, `display: standalone`, `start_url: /`, cores, ícones 192/512 e `apple-touch-icon` de 180px; use um ícone simples gerado por você) e um service worker mínimo.
4. Configure o roteamento SPA no Cloudflare Pages: o arquivo `web/public/_redirects` com `/* /index.html 200`.
5. No README, explique como conectar o repositório ao Cloudflare Pages (pasta raiz `web`, build `npm run build`, saída `dist`, variáveis `VITE_*`).

**Aceite:** `npm run build` passa, e o site publicado abre e pode ser "adicionado à tela de início" no iPhone.

### Fase 1 – Login e papéis
1. **Rota `/login`:** e-mail + senha (`signInWithPassword`) e link "Esqueci minha senha" (`resetPasswordForEmail`, com redirect para `/definir-senha`).
2. **Rota `/definir-senha`:** a tela onde caem os links de convite e de recuperação. Trate a sessão vinda da URL, peça a nova senha duas vezes (mínimo de 8 caracteres) e chame `updateUser({ password })`.
3. **Depois do login, chame `meu_perfil()` e redirecione:**
   - `psicologa` → `/p` (área da psicóloga);
   - `paciente` → `/` (área da paciente);
   - `desconhecido` → mensagem "Conta sem acesso", com botão de sair.
4. **Rotas protegidas por papel:** quem não está logado vai para `/login`.
5. **Consentimento da paciente (nova migração):** adicione `paciente.consentimento_em timestamptz` e uma RPC `registrar_consentimento()` que preenche esse campo nas linhas do usuário logado. No primeiro acesso, a paciente vê um termo curto (o que é coletado, quem vê, que ela pode pedir exclusão) e só segue depois de aceitar. Deixe o texto do termo num arquivo separado, para a psicóloga revisar.

**Aceite:** a psicóloga (criada pelo README) entra e cai em `/p`. Um paciente convidado define a senha, aceita o termo e cai em `/`. Uma rota da psicóloga acessada pela paciente redireciona.

### Fase 2 – Psicóloga: pacientes e convite
1. **`/p`:** lista de pacientes (nome, status do vínculo, se já criou conta = `usuario_id` não nulo, último registro do diário).
2. **`/p/pacientes/novo`:** formulário com nome, CPF (máscara + validação), telefone com DDD (máscara) e e-mail.
   - Envio: `supabase.functions.invoke('convidar-paciente', { body })`.
   - Sucesso: tela com **"Enviar pelo WhatsApp"** (abre `whatsapp`), **"Copiar link"** e o aviso de que o link expira.
   - Erros da function (409 = já cadastrado) aparecem em linguagem simples.
3. **`/p/pacientes/:id`:** dados do paciente e botão "Gerar novo link de acesso", para quando o link expirou. Isso pede uma Edge Function nova, `reenviar-acesso`, que verifica se a psicóloga é dona do paciente e gera um link `recovery` ou `magiclink`.

**Aceite:** a psicóloga cadastra um paciente de teste (use um e-mail seu), envia o link para si mesma pelo WhatsApp, e o paciente consegue entrar.

### Fase 3 – Diário do sono
1. **Na página do paciente, a psicóloga clica "Atribuir diário do sono".** Isso cria uma `atividade` com `modelo_id=1`, `recorrencia='diaria'` e o título do modelo, e não deixa duplicar se já houver uma ativa.
2. **Formulário dinâmico:** um componente que renderiza `modelo_atividade.campos`:
   - `hora` → seletor de hora;
   - `numero` → stepper;
   - `escala` → botões de 1 a 5;
   - `sim_nao` → dois botões;
   - `texto` → textarea opcional.
3. **Paciente (`/`):** mostra o card "Diário do sono – hoje" (preenchido ou pendente) e o botão para preencher. Ao enviar, insere em `entrega` com `respostas` (JSON). Permita no máximo um registro por dia por atividade; se já existir, mostre o registro do dia.
4. **Paciente:** histórico dos próprios registros, com o comentário da psicóloga quando houver.
5. **Psicóloga:** na página do paciente, tabela dos últimos 14 dias (data, deitou, dormiu, acordou, despertares, qualidade, telas) com os dias sem registro em destaque. Abrir um registro marca `lida_em`; a psicóloga pode deixar um comentário.

**Aceite:** o fluxo completo (atribuir → preencher → psicóloga vê → comenta → paciente vê o comentário) funciona com as contas de teste, e a RLS impede que uma conta veja dados de outra.

### Fase 4 – Lembretes por push (o coração do teste)

**Chaves VAPID:**
- Gere com `npx web-push generate-vapid-keys`.
- A pública vai em `VITE_VAPID_PUBLIC_KEY`.
- A pública, a privada e um e-mail de contato vão em `supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:...`.

**Ativar notificações (paciente):**
1. Se o app **não** estiver instalado (`display-mode: standalone` / `navigator.standalone`), mostre o passo a passo do iPhone: Safari → Compartilhar → "Adicionar à Tela de Início" → abrir pelo ícone. Explique que no iPhone as notificações só funcionam assim (iOS 16.4+).
2. Com o app instalado, mostre o botão "Ativar lembretes". A permissão **tem que** ser pedida a partir do toque no botão.
3. Ao aceitar, faça `pushManager.subscribe` e salve em `inscricao_push` (endpoint, p256dh, auth), com upsert por endpoint.
4. Crie uma tela "Configurações" com o estado das notificações, o botão para reativar e o botão de sair.

**Lembretes (psicóloga):**
1. Na página do paciente, a psicóloga gerencia os `lembrete` da atividade do diário: mensagem, hora, dias da semana, ativo/inativo.
2. Ofereça sugestões que ela pode editar (o texto final é dela):
   - 21:00 – "Hora de diminuir as luzes e deixar as telas de lado."
   - 22:30 – "Hora de ir para a cama."
   - 07:30 – "Bom dia! Registre como foi sua noite no diário."
3. Mostre se a paciente já ativou as notificações, ou seja, se existe `inscricao_push` para o `usuario_id` dela. Isso exige uma RPC `security definer` que retorna só um booleano.

**Envio (nova migração + nova Edge Function `enviar-lembretes`):**
1. **Migração:**
   - habilite `pg_cron` e `pg_net`;
   - crie um job que chama a function a cada 5 minutos;
   - leia a URL da function e o `CRON_SECRET` do **Supabase Vault** (`vault.decrypted_secrets`), sem nada hardcoded. Documente no README o SQL que o humano roda uma vez para gravar esses dois segredos no Vault.
2. **Function `enviar-lembretes`:**
   - `verify_jwt = false`, mas exige o header `Authorization: Bearer <CRON_SECRET>` e responde 401 sem ele;
   - busca os lembretes ativos devidos: hora já passou no fuso do paciente (`paciente.fuso_horario`), dentro de uma janela de 10 minutos, dia da semana incluído em `dias_semana` e ainda não enviados hoje (`ultimo_envio`). Prefira uma função SQL que faz essa seleção;
   - para cada um, insere em `envio_notificacao`, envia o push para todas as `inscricao_push` da paciente (payload: `title`, `body`, `url`, `envio_id`) e atualiza `ultimo_envio`;
   - remove as inscrições que responderem 404 ou 410;
   - use uma lib de Web Push compatível com Deno (teste `jsr:@negrel/webpush`; se `npm:web-push` funcionar no Edge Runtime, também serve) e verifique o envio de verdade.
3. **Service worker:**
   - no `push`, exibe a notificação;
   - no `notificationclick`, abre ou foca o app em `url?envio=<id>`.
4. **Medir abertura:** a app, ao abrir com `?envio=`, chama a RPC `marcar_notificacao_aberta(envio_id)`. Ela é `security definer`, confere que o envio pertence ao usuário e só preenche `aberto_em` se estiver nulo.
5. **Psicóloga:** na página do paciente, mostre, nos últimos 14 dias, quantas notificações foram enviadas, quantas abertas e quantos diários preenchidos.

**Aceite:** num iPhone de teste com o app instalado, um lembrete marcado para daqui a 5–10 minutos chega, tocar nele abre o diário, e `aberto_em` é preenchido. O mesmo funciona num Android/Chrome.

### Fase 5 – Acabamento e ensaio
1. **Estados vazios, carregamento e erro** em todas as telas, mais uma mensagem amigável quando estiver offline.
2. **Revisão de segurança:** liste todas as tabelas e policies, tente acessar dados de outra conta pelo console do navegador com a chave anon e registre o resultado em `docs/revisao-seguranca.md`.
3. **Guia rápido para a psicóloga** (`docs/guia-psicologa.md`) e **para a paciente** (`docs/guia-paciente.md`, com prints do passo a passo do iPhone), em linguagem simples.
4. **Ensaio completo com contas de teste:** a psicóloga e uma "paciente" interpretada por nós, num iPhone, durante 2–3 dias, antes de convidar a paciente real.

---

## 6. Fora do escopo agora (não implementar)

Agenda e sessões na interface (as tabelas existem, mas ficam sem tela), prontuário (`evolucao`) na interface, pagamentos, chat livre, anexos, outros tipos de atividade além do diário, envio por e-mail ou SMS, app nativo, IA.

---

## 7. Decisões que dependem dos humanos

Se encontrar uma destas, **pergunte em vez de decidir:**
- **O nome final do app** (o candidato é "Alinhavo").
- **Os textos finais dos lembretes e as perguntas do diário do sono:** a psicóloga revisa.
- **O texto do termo de consentimento:** a psicóloga revisa.
- **Qualquer mudança no modelo de dados** que altere o significado das tabelas existentes.
- **Qualquer coisa que gere custo.**

---

## 8. Ambiente e comandos úteis

```bash
# front-end
cd web && npm install && npm run dev

# nova migração
npx supabase migration new nome_da_mudanca

# tipos do banco
npx supabase gen types typescript --project-id <PROJECT_ID> > web/src/lib/database.types.ts

# segredos das functions
npx supabase secrets set NOME=valor --project-ref <PROJECT_ID>
```

- **Ambiente de desenvolvimento:** o plano gratuito do Supabase permite um segundo projeto. Se possível, crie um projeto `dev` separado do de produção, para testar migrações e functions sem tocar nos dados da paciente real.
- **Sistema do desenvolvedor:** Windows + PowerShell. Comandos de terminal nos READMEs devem funcionar no PowerShell.
