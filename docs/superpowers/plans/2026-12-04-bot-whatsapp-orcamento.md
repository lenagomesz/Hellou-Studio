# Bot de orçamento no WhatsApp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Helena encaminha a mensagem do cliente para o número da loja no WhatsApp e o bot responde só a ela, com o que leu, os 4 preços e 4 textos prontos para copiar.

**Architecture:** Webhook oficial da Meta (Cloud API) em `/api/webhooks/whatsapp`. GET faz o handshake de verificação; POST valida `X-Hub-Signature-256` sobre o corpo cru, aceita **somente** mensagens de texto vindas do número pessoal da Helena, descarta qualquer outra sem gravar nada, evita processar a mesma mensagem duas vezes e responde pela Graph API usando o motor `buildQuote` que já existe.

**Tech Stack:** Next.js 16.2.7 App Router (route handlers; leia `node_modules/next/dist/docs/01-app/` antes de usar APIs de roteamento), TypeScript, Vitest, Supabase (service role), Graph API da Meta via `fetch`.

**Spec:** `docs/superpowers/specs/2026-12-04-agentes-whatsapp-fotos-seguranca-design.md` (§4, §5, §8, §10 item 2).

## Global Constraints

- O bot fala **só com a Helena**; nunca envia nada a outro número (antimeta do spec §2).
- Mensagens de qualquer remetente que não seja `WHATSAPP_OWNER_NUMBER` são descartadas **sem gravar conteúdo, número ou texto** (spec §10.2). Não registrar o número nem o texto em logs.
- POST sem assinatura válida: 401 e nada é processado. Sem `WHATSAPP_APP_SECRET` configurado: 503 em produção (mesmo padrão de `app/api/webhooks/mercadopago/route.ts`).
- Comparação de assinatura e do token de verificação em tempo constante (`timingSafeEqual`).
- Erros nunca vazam detalhes ao chamador (corpo genérico).
- Variáveis de ambiente (nomes exatos): `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_OWNER_NUMBER` (só dígitos com DDI, ex. `5547999999999`). Nenhum valor real em código ou testes além de valores falsos.
- Textos ao cliente (as 4 respostas prontas) vêm de `buildQuote` e já respeitam a regra de marca (sem /filamento|fatiador|impress/i). Mensagens só para a Helena podem citar "fatiador".
- Nada de PR, merge, push para outro branch, nem executar SQL em banco algum. Branch: `claude/wizardly-clarke-oo5gdd`.

## Review Focus

- Mensagem repetida pela Meta (mesmo `id`) responde uma vez só.
- Remetente desconhecido (cliente que escreveu para a loja): 200 e nenhuma resposta, nenhuma gravação.
- Corpo adulterado ou assinatura de outro segredo: 401.
- Eventos que não são texto (status de entrega, imagem, áudio, eco do app): 200; imagem/áudio da Helena recebem uma frase curta pedindo texto.
- Falha ao enviar a resposta: libera o `id` e devolve 500 para a Meta tentar de novo, sem resposta duplicada quando a Meta repete.

## File Structure

- `lib/whatsapp-cloud.ts` (novo): assinatura, normalização de número, leitura do payload, envio de texto.
- `lib/whatsapp-dedupe.ts` (novo): `claimMessage`, `releaseMessage`, `purgeOldMessageClaims`.
- `supabase/migrations/20261204_whatsapp_message_claims.sql` (novo): tabela de ids já processados.
- `lib/whatsapp-bot.ts` (novo): transforma o texto da Helena nas mensagens de resposta.
- `app/api/webhooks/whatsapp/route.ts` (novo): GET + POST.
- `app/api/cron/admin-reminders/route.ts`: chamar `purgeOldMessageClaims`.
- `docs/WHATSAPP_BOT_PASSO_A_PASSO.md` (novo), `.env.example`, `lib/service-health.ts`: configuração.

---

### Task 1: Cliente da API do WhatsApp (assinatura, leitura, envio)

**Files:**
- Create: `lib/whatsapp-cloud.ts`
- Test: `lib/whatsapp-cloud.test.ts`

**Interfaces:**
- Produces:
  - `verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean` — header no formato `sha256=<hex>`; HMAC-SHA256 do corpo cru; `false` para header ausente, malformado ou de tamanho diferente.
  - `verifyHandshake(params: URLSearchParams, verifyToken: string): string | null` — devolve o `hub.challenge` quando `hub.mode === 'subscribe'` e `hub.verify_token` confere (tempo constante); senão `null`.
  - `normalizeNumber(value: string): string` — só dígitos.
  - `type IncomingMessage = { id: string; from: string; type: string; text: string | null }`
  - `extractMessages(payload: unknown): IncomingMessage[]` — percorre `entry[].changes[].value.messages[]` com validação defensiva (qualquer forma inesperada vira lista vazia, nunca lança); `text` só para `type === 'text'` (`message.text.body`); ignora `statuses`.
  - `sendWhatsAppText(to: string, body: string): Promise<void>` — `POST https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, header `Authorization: Bearer ${WHATSAPP_ACCESS_TOKEN}`, corpo `{ messaging_product: 'whatsapp', to, type: 'text', text: { body } }`; lança `Error` sem incluir token nem número quando faltam variáveis ou a resposta não é 2xx.

- [ ] **Step 1: Write the failing tests** em `lib/whatsapp-cloud.test.ts`: assinatura válida passa; corpo alterado falha; header sem `sha256=`, vazio, nulo e com tamanho errado falham; handshake devolve o challenge com token certo e `null` com token errado ou modo diferente; `normalizeNumber('+55 (47) 99999-9999') === '5547999999999'`; `extractMessages` com payload de texto devolve `[{id:'wamid.1', from:'5547999999999', type:'text', text:'42g 3h20'}]`; payload só com `statuses` devolve `[]`; imagem devolve `text: null`; `null`, string e objeto sem `entry` devolvem `[]`; `sendWhatsAppText` com `fetch` mockado chama a URL, o header e o corpo exatos acima, e lança erro cuja mensagem não contém o token nem o número quando o status é 400.
- [ ] **Step 2: Run** `npx vitest run lib/whatsapp-cloud.test.ts` — Expected: FAIL (módulo inexistente).
- [ ] **Step 3: Implement** as funções acima em `lib/whatsapp-cloud.ts` (usar `createHmac`/`timingSafeEqual` de `node:crypto`; comparar buffers só se o tamanho for igual).
- [ ] **Step 4: Run** o mesmo comando — Expected: PASS.
- [ ] **Step 5: Commit** `feat: add WhatsApp Cloud API helpers` (arquivos explícitos, nunca `git add -A`).

---

### Task 2: Deduplicação de mensagens

**Files:**
- Create: `supabase/migrations/20261204_whatsapp_message_claims.sql`, `lib/whatsapp-dedupe.ts`
- Modify: `app/api/cron/admin-reminders/route.ts`
- Test: `lib/whatsapp-dedupe.test.ts`

**Interfaces:**
- Consumes: `getSupabaseAdmin` de `@/lib/supabase` (mesmo padrão de `lib/quote-history.ts`; leia-o e copie o estilo de mock do teste `lib/quote-history.test.ts`).
- Produces:
  - `claimMessage(messageId: string): Promise<boolean>` — `true` se este `id` ainda não tinha sido reivindicado (insert), `false` se já existia (violação de unicidade). Qualquer outro erro de banco lança.
  - `releaseMessage(messageId: string): Promise<void>` — apaga a reivindicação (usado quando o envio falha).
  - `purgeOldMessageClaims(now?: Date): Promise<void>` — apaga reivindicações com mais de 7 dias.
  - Constante `MESSAGE_CLAIM_RETENTION_DAYS = 7`.

Tabela: `public.whatsapp_message_claims (message_id text primary key, created_at timestamptz not null default now())`, índice em `created_at`, RLS ligado e `revoke all ... from anon, authenticated` (mesmo padrão de `20261204_quote_history.sql`). Guarda **somente o id da mensagem**, nada de número ou texto. A migração **não** é aplicada por ninguém; a Helena aplica manualmente.

- [ ] **Step 1: Write the failing tests**: `claimMessage` devolve `true` no primeiro insert e `false` quando o erro tem `code === '23505'`; outro erro lança; `releaseMessage` apaga pelo id; `purgeOldMessageClaims` apaga com `created_at < now - 7 dias`.
- [ ] **Step 2: Run** `npx vitest run lib/whatsapp-dedupe.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** o SQL e `lib/whatsapp-dedupe.ts`; em `admin-reminders/route.ts` chamar `purgeOldMessageClaims(now)` num `try/catch` separado, logo após o bloco de `purgeOldQuotes`, no mesmo estilo (falha só registra e nunca interrompe os lembretes).
- [ ] **Step 4: Run** `npx vitest run lib/whatsapp-dedupe.test.ts app/api/cron` e `npm run db:check` — Expected: PASS / exit 0.
- [ ] **Step 5: Commit** `feat: add WhatsApp message de-duplication`.

---

### Task 3: O que o bot responde à Helena

**Files:**
- Create: `lib/whatsapp-bot.ts`
- Test: `lib/whatsapp-bot.test.ts`

**Interfaces:**
- Consumes: `buildQuote(message: string): QuoteOutcome` de `lib/quote-engine.ts` (campos `status`, `input`, `quote.options`, `replies: Array<{markup;text}>`, `notes`, `helpText`, `missing`).
- Produces: `buildOwnerReplies(text: string | null): string[]` — lista ordenada de mensagens a enviar à Helena.
  - `text` nulo (mídia): uma mensagem pedindo que ela encaminhe o texto do cliente.
  - `status: 'ok'`: (1) resumo: linha `Li: 42 g · 3h20 · 1 unidade` (mesmo formato da página `app/dashboard/orcamento/page.tsx`; extrair o formatador para `lib/quote-format.ts` e reutilizá-lo em ambos, mantendo o teste da página passando), os 4 preços totais por markup e as `notes`; (2) depois uma mensagem por opção contendo **somente** o texto pronto de `replies`, para encaminhar com um toque.
  - `status: 'needs_data'`: uma mensagem com `helpText` (pode citar "fatiador", é só para ela).
  - Mensagens com mais de 4000 caracteres são cortadas para 4000 (limite do WhatsApp é 4096).

- [ ] **Step 1: Write the failing tests**: `'42g 3h20'` gera 1 resumo + 4 respostas (5 mensagens), o resumo começa com `Li: 42 g · 3h20 · 1 unidade` e contém `R$ 36` (unidade, markup 2,0 conforme `lib/quote-pricing` testes: 42 g + 3h20 → 36/45/54/64); nenhuma das 4 respostas casa /filamento|fatiador|impress/i; `'oi tudo bem'` devolve 1 mensagem com o texto de ajuda; `null` devolve 1 mensagem de mídia; texto com link devolve a nota de licença no resumo; nenhuma mensagem passa de 4000 caracteres.
- [ ] **Step 2: Run** `npx vitest run lib/whatsapp-bot.test.ts app/dashboard/orcamento` — Expected: FAIL.
- [ ] **Step 3: Implement** `lib/quote-format.ts` (extraído da página) e `lib/whatsapp-bot.ts`; ajustar a página para importar o formatador.
- [ ] **Step 4: Run** o mesmo comando — Expected: PASS (inclui o teste existente da página).
- [ ] **Step 5: Commit** `feat: build WhatsApp owner replies from the quote engine`.

---

### Task 4: Rota do webhook

**Files:**
- Create: `app/api/webhooks/whatsapp/route.ts`
- Test: `app/api/webhooks/whatsapp/__tests__/route.test.ts`

**Interfaces:**
- Consumes: tudo das Tasks 1–3; `durableRateLimit` de `@/lib/durable-rate-limit` (testes devem `vi.mock` esse módulo por causa do `server-only`); `structuredLog` de `@/lib/observability`.
- Produces: `GET(request)` e `POST(request)`; `export const runtime = 'nodejs'`.

Comportamento:
- **GET**: `verifyHandshake` com `WHATSAPP_VERIFY_TOKEN`; sucesso devolve o challenge como texto puro com 200; falha ou variável ausente devolve 403.
- **POST** (nesta ordem): (1) sem `WHATSAPP_APP_SECRET`: 503 em produção; (2) lê o corpo **cru** com `request.text()` (limite de 256 KB, senão 413); (3) `verifyMetaSignature` falhou: 401 `{error:'Assinatura inválida'}`; (4) `JSON.parse` falhou: 400; (5) `extractMessages`; (6) para cada mensagem: descartar quando `normalizeNumber(from) !== normalizeNumber(WHATSAPP_OWNER_NUMBER)` (ou quando a variável não está configurada) sem gravar nada e sem logar número ou texto; (7) `durableRateLimit(request, 'whatsapp-owner', { maxRequests: 120, windowMs: 3600_000 })`, se excedido não responde e devolve 200; (8) `claimMessage(id)` falso: pular (duplicada); (9) `buildOwnerReplies` e envio sequencial com `sendWhatsAppText`; (10) se o envio falhar: `releaseMessage(id)`, log estruturado sem dados pessoais e retorna 500 `{error:'Erro interno'}`. Resposta final: 200 `{received:true}`.

- [ ] **Step 1: Write the failing tests** (mocks de `@/lib/whatsapp-cloud` só para `sendWhatsAppText`, `@/lib/whatsapp-dedupe`, `@/lib/durable-rate-limit`; assinatura calculada de verdade com `createHmac` e segredo falso): GET certo devolve o challenge, GET com token errado 403; POST sem assinatura 401; assinatura de outro segredo 401; mensagem da Helena com `42g 3h20` envia 5 textos para o número dela e devolve 200; remetente desconhecido devolve 200 com **zero** envios e zero chamadas a `claimMessage`; mesma mensagem duas vezes (`claimMessage` retorna `false`) envia zero; mídia da Helena envia 1 texto; payload de `statuses` devolve 200 sem envios; falha no envio chama `releaseMessage` e devolve 500; segredo ausente em produção devolve 503; JSON inválido com assinatura válida devolve 400; limite de uso excedido devolve 200 sem envios.
- [ ] **Step 2: Run** `npx vitest run app/api/webhooks/whatsapp` — Expected: FAIL.
- [ ] **Step 3: Implement** a rota conforme o comportamento acima (consultar `app/api/webhooks/mercadopago/route.ts` só para o estilo de resposta/erro).
- [ ] **Step 4: Run** `npx vitest run app/api/webhooks lib` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: add WhatsApp webhook that answers only the owner`.

---

### Task 5: Configuração e passo a passo para a Helena

**Files:**
- Create: `docs/WHATSAPP_BOT_PASSO_A_PASSO.md`
- Modify: `.env.example`, `lib/service-health.ts` (+ seu teste, se existir)

- [ ] **Step 1:** Em `.env.example` acrescentar as 5 variáveis `WHATSAPP_*` vazias com um comentário de uma linha cada. Em `lib/service-health.ts`, seguindo o padrão da linha do `MERCADO_PAGO_WEBHOOK_SECRET`, reportar como "não configurado" quando faltar qualquer uma das 5 (sem nunca exibir valores); ajustar/adicionar o teste correspondente.
- [ ] **Step 2:** Escrever `docs/WHATSAPP_BOT_PASSO_A_PASSO.md` em português simples, para quem usa só celular/iPad, sem jargão: pré-requisitos (número da loja no app WhatsApp Business versão 2.24.17 ou superior); criar conta em developers.facebook.com e um app do tipo Business com o produto WhatsApp; conectar o número da loja por coexistência; onde copiar cada valor (segredo do app, ID do número, token de acesso permanente do usuário do sistema); onde colar na Vercel (Settings → Environment Variables) e **não** colar chaves em conversas; configurar o webhook (URL `https://<domínio>/api/webhooks/whatsapp`, token de verificação inventado por ela, assinar o campo `messages`); como testar (mandar "42g 3h20" do WhatsApp pessoal para o número da loja); como confirmar que clientes são ignorados; checagem de preço das mensagens na tabela da Meta antes de uso em produção; e a tabela de problemas comuns. Marcar claramente o que ainda **não foi confirmado** (cadastro de coexistência vs Canal; preços).
- [ ] **Step 3: Run** `npx vitest run lib && npx tsc --noEmit && npm run lint && npm run db:check` — Expected: tudo verde, 0 erros de lint.
- [ ] **Step 4: Commit** `docs: add WhatsApp bot setup guide and config checks`.
