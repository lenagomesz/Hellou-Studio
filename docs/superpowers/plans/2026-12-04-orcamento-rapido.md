# Orçamento Rápido (motor + chat no dashboard) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Helena cola a mensagem de um cliente numa página do dashboard e recebe, em segundos, as 4 opções de preço da calculadora e um texto de resposta pronto para copiar.

**Architecture:** Funções puras em `lib/` (preço, leitura da mensagem, resposta) sem rede e sem IA; uma rota admin fina que valida, limita uso, chama o motor e grava histórico; uma página cliente que mostra o resultado. O mesmo motor será reutilizado pelo bot do WhatsApp em plano futuro (`docs/superpowers/specs/2026-12-04-agentes-whatsapp-fotos-seguranca-design.md`, §4).

**Tech Stack:** Next.js 16.2 (App Router), React 19, TypeScript, Supabase (`getSupabaseAdmin`), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-agentes-whatsapp-fotos-seguranca-design.md` (§5 Agente de orçamento, §10 decisões).

## Global Constraints

- Este projeto usa uma versão do Next.js com mudanças incompatíveis: **antes de escrever rota ou página, ler a página correspondente em `node_modules/next/dist/docs/01-app/`** (`AGENTS.md`). `params` de rota é `Promise`; o arquivo de interceptação é `proxy.ts`, não `middleware.ts`.
- Preço calculado **só por código**; nenhuma chamada ao Gemini neste plano.
- Parâmetros da fórmula: filamento R$ 120/kg · 220 W · R$ 0,85/kWh · desgaste R$ 2,50/h · preparo 15 min × R$ 10/h · falha 10% · preço mínimo R$ 15 · markups 2,0 / 2,5 / 3,0 / 3,5 (valores de `app/dashboard/calculadora/page.tsx`).
- Texto ao cliente **não** pode conter "filamento", "fatiador" nem "impress" (regra de marca: não expor detalhes de fabricação).
- Migrações: arquivo `supabase/migrations/YYYYMMDD_nome.sql`, nunca editar migração já aplicada, `enable row level security` e `revoke all ... from anon, authenticated` (service role only), sem `DISABLE ROW LEVEL SECURITY`. A Helena aplica a migração manualmente no SQL Editor; **não** rodar `supabase db push`.
- Permissão da rota e do menu: `requests.manage`. Limite de uso por usuário: 120 consultas/hora.
- Histórico guarda no máximo 500 caracteres da mensagem e é apagado após **30 dias**.
- Nos testes, valores em reais saem de `Intl.NumberFormat('pt-BR')` com **espaço não separável** entre `R$` e o número: comparar após `.replace(/\s/g, ' ')`.
- Verificação final de cada tarefa: `npx vitest run <arquivo>` e `npx tsc --noEmit` sem erros.

## Review Focus

1. Números que não são peso nem tempo ("entrega em 3 dias", "10 peças", "20 cm") não podem virar gramas/horas → testes em Task 2.
2. Quantidade ("quero 5 unidades"): preço é por unidade e o total multiplica por quantidade → Task 2 e Task 3.
3. Valores absurdos (0 g, 99999 g, 1000 h) devem pedir confirmação, nunca gerar preço → Task 3.
4. Peça minúscula não pode ficar abaixo de R$ 15 → Task 1.
5. Mensagem vazia, gigante (>4000 caracteres) ou só com link: erro claro / pedido de peso e tempo, nunca tela em branco → Tasks 3 e 4.

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `lib/quote-pricing.ts` (novo) | Fórmula da calculadora, arredondamento, constantes |
| `lib/quote-parse.ts` (novo) | Extrai peso, tempo, quantidade e links do texto |
| `lib/quote-engine.ts` (novo) | Une parse + preço + texto da resposta; devolve `QuoteOutcome` |
| `lib/quote-history.ts` (novo) | `saveQuote`, `purgeOldQuotes` |
| `supabase/migrations/20261204_quote_history.sql` (novo) | Tabela `quote_history` |
| `app/api/admin/quote/route.ts` (novo) | `POST` autenticado |
| `app/dashboard/orcamento/page.tsx` (novo) | Chat/página do orçamento |
| `app/dashboard/calculadora/page.tsx` (editar) | Passa a usar `calculateQuote` |
| `components/admin/admin-navigation.ts` (editar) | Item de menu |
| `app/api/cron/admin-reminders/route.ts` (editar) | Chama `purgeOldQuotes` |

---

### Task 1: Fórmula de preço compartilhada

**Files:**
- Create: `lib/quote-pricing.ts`, `lib/quote-pricing.test.ts`
- Modify: `app/dashboard/calculadora/page.tsx` (bloco `arredondarPreco` na linha ~79 e o `useMemo` `resultado` nas linhas ~86-121)

**Interfaces:**
- Produces:
  - `QUOTE_DEFAULTS` (objeto `as const` com `filamentPricePerKg, powerWatts, kwhCost, wearPerHour, prepMinutes, laborPerHour, failurePercent, minimumPrice, markups`)
  - `type QuoteInput = { weightGrams: number; hours: number; minutes: number; quantity?: number; overrides?: Partial<Omit<typeof QUOTE_DEFAULTS, 'markups'>> }`
  - `type QuoteResult = { unitCost: { filament: number; energy: number; wear: number; labor: number; total: number }; quantity: number; options: Array<{ markup: number; unitPrice: number; totalPrice: number }> }`
  - `arredondarPreco(value: number): number`
  - `calculateQuote(input: QuoteInput): QuoteResult | null` (`null` quando peso e tempo são ambos 0)

- [ ] **Step 1: Write the failing tests** em `lib/quote-pricing.test.ts`:
  - `arredondarPreco`: `8.2→9`, `12.1→12.5`, `55.4→55`, `101→105`.
  - `calculateQuote({weightGrams:42,hours:3,minutes:20})`: `unitCost.total` ≈ `18.1463` (5 casas), `options.map(o=>o.unitPrice)` igual a `[36,45,54,64]`.
  - `{weightGrams:300,hours:12,minutes:0}` → `[160,195,235,275]`.
  - Peça minúscula `{weightGrams:1,hours:0,minutes:6}` → todas as opções `15` (piso mínimo).
  - `quantity: 5` → `totalPrice === unitPrice * 5`; `quantity` omitida → 1.
  - `{weightGrams:0,hours:0,minutes:0}` → `null`.
  - `overrides: { filamentPricePerKg: 200 }` altera `unitCost.filament` para `8.4` no caso de 42 g.
- [ ] **Step 2: Run** `npx vitest run lib/quote-pricing.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3: Implement** `lib/quote-pricing.ts` com as assinaturas acima. `arredondarPreco` é a função atual da calculadora, movida sem alterar regras (≤10 teto inteiro; ≤30 teto de 0,5; ≤100 `Math.round`; acima, teto de 5). Cada `unitPrice` = `arredondarPreco(Math.max(unitCost.total * markup, minimumPrice))`; `unitCost.total` = (filamento + energia + desgaste + mão de obra) × (1 + falha/100).
- [ ] **Step 4: Refatorar a calculadora**: substituir a função local e o cálculo do `useMemo` por `calculateQuote`, passando os campos do formulário em `overrides` (`precoKg→filamentPricePerKg`, `potenciaWatts→powerWatts`, `custoKwh→kwhCost`, `custoDesgasteHora→wearPerHour`, `tempoPreparoMinutos→prepMinutes`, `valorHoraMaoDeObra→laborPerHour`, `custosFalha→failurePercent`). A interface `resultado` usada pelo JSX (`custoFilamento`, `custoEnergia`, `custoDesgaste`, `custoMaoDeObra`, `custoTotal`, `sugestoes: {markup, preco}[]`) continua igual, montada a partir do retorno. Nenhuma mudança visual.
- [ ] **Step 5: Run** `npx vitest run lib/quote-pricing.test.ts && npx tsc --noEmit` → PASS. Conferir à mão na página `/dashboard/calculadora` (npm run dev): 42 g + 3h20 mostra 36 / 45 / 54 / 64.
- [ ] **Step 6: Commit** `feat: share quote pricing formula with calculator`

---

### Task 2: Leitura da mensagem do cliente

**Files:**
- Create: `lib/quote-parse.ts`, `lib/quote-parse.test.ts`

**Interfaces:**
- Produces: `type ParsedQuoteMessage = { weightGrams: number | null; hours: number | null; minutes: number | null; quantity: number; links: string[] }` e `parseQuoteMessage(text: string): ParsedQuoteMessage`.

- [ ] **Step 1: Write the failing tests** (`it.each` com a tabela):
  - `"42g 3h20"` → peso 42, horas 3, minutos 20.
  - `"42 g, 3 h 20 min"`, `"42,5g e 3h"` → 42.5 / 3 / 0.
  - `"1,2kg"` → 1200 g; `"45min"` → horas 0, minutos 45; `"2 horas e 30 minutos"` → 2 / 30.
  - **Falsos positivos** (Review Focus 1): `"preciso em 3 dias, 20 cm de altura, 10 peças"` → peso `null`, horas `null`, minutos `null`, quantidade 10.
  - `"quero 5 unidades"` e `"5x"` → quantidade 5; sem indicação → 1; `"0 unidades"` → 1.
  - Links: `"olha https://makerworld.com/pt/models/123 e http://x.com/a"` → ambos em `links`, na ordem; sem link → `[]`.
  - Texto vazio → todos `null`, quantidade 1, `links []`.
- [ ] **Step 2: Run** `npx vitest run lib/quote-parse.test.ts` → FAIL.
- [ ] **Step 3: Implement** `parseQuoteMessage`. Peso só com unidade (`g`, `gr`, `grama(s)`, `kg`), tempo só com `h`/`hora(s)`/`min`/`minuto(s)` (dígitos logo após `h` sem unidade, como em `3h20`, contam como minutos); aceitar vírgula ou ponto decimal; quantidade por `(\d+)\s*(unidades?|unid|un|pe[çc]as?|pçs?)` ou `(\d+)\s*x\b`, mínimo 1, máximo 1000.
- [ ] **Step 4: Run** o teste → PASS.
- [ ] **Step 5: Commit** `feat: parse weight, time, quantity and links from customer messages`

---

### Task 3: Motor de orçamento e texto de resposta

**Files:**
- Create: `lib/quote-engine.ts`, `lib/quote-engine.test.ts`

**Interfaces:**
- Consumes: `parseQuoteMessage`, `calculateQuote`, `QuoteResult`, `DEFAULT_PRODUCTION_LEAD_TIME` (de `lib/production.ts`).
- Produces:
  ```ts
  type QuoteOutcome =
    | { status: 'ok'; quote: QuoteResult; replies: Array<{ markup: number; text: string }>; notes: string[]; hasLink: boolean; input: { weightGrams: number; hours: number; minutes: number; quantity: number } }
    | { status: 'needs_data'; missing: Array<'weight' | 'time'>; outOfRange: boolean; helpText: string; notes: string[]; hasLink: boolean };
  function buildQuote(message: string): QuoteOutcome
  ```
  Limites: peso entre 1 e 5000 g; tempo total entre 1 e 12000 min (200 h). Fora disso → `needs_data` com `outOfRange: true`.

- [ ] **Step 1: Write the failing tests:**
  - `buildQuote("42g 3h20")` → `status 'ok'`, `quote.options` com preços `[36,45,54,64]`, 4 `replies`, cada um contendo `R$ 45,00` (formato `pt-BR`) no de markup 2.5 e `DEFAULT_PRODUCTION_LEAD_TIME`.
  - Nenhum texto em `replies` casa `/filamento|fatiador|impress/i`.
  - `"42g 3h20 quero 3 unidades"` → resposta cita valor por unidade e total (45 × 3 = `R$ 135,00`).
  - `"https://makerworld.com/pt/models/1"` (só link) → `needs_data`, `missing ['weight','time']`, `hasLink true`, `helpText` pede "peso e tempo do fatiador" e `notes` contém lembrete de **licença comercial**.
  - `"42g"` → `needs_data`, `missing ['time']`.
  - Valores absurdos (Review Focus 3): `"0g 2h"`, `"99999g 2h"`, `"10g 1000h"` → `needs_data` com `outOfRange true`, sem `quote`.
  - Mensagem sem link e com dados completos → `notes` sem lembrete de licença.
- [ ] **Step 2: Run** `npx vitest run lib/quote-engine.test.ts` → FAIL.
- [ ] **Step 3: Implement** `buildQuote` e `buildCustomerReply` (interna). Texto da resposta em pt-BR, cordial e curto: valor, "por unidade" + total se quantidade > 1, prazo de produção, "frete calculado à parte", pergunta de confirmação. Moeda via `Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'})`. Nada de desconto, estoque ou promessa que o sistema não conheça.
- [ ] **Step 4: Run** o teste → PASS.
- [ ] **Step 5: Commit** `feat: add quote engine with customer-ready replies`

---

### Task 4: Histórico, migração e rota

**Files:**
- Create: `supabase/migrations/20261204_quote_history.sql`, `lib/quote-history.ts`, `lib/quote-history.test.ts`, `app/api/admin/quote/route.ts`, `app/api/admin/quote/__tests__/route.test.ts`
- Modify: `app/api/cron/admin-reminders/route.ts` (chamar `purgeOldQuotes()` dentro do fluxo existente, antes de `finishCronRun`, sem alterar o restante)

**Interfaces:**
- Consumes: `buildQuote`, `QuoteOutcome`, `requirePermission` (`lib/api.ts`), `durableRateLimit(request, scope, {maxRequests, windowMs})`, `getSupabaseAdmin`.
- Produces:
  - Tabela `public.quote_history (id uuid pk default gen_random_uuid(), created_by uuid references public.users(id) on delete set null, input_excerpt text not null, weight_grams numeric, minutes_total integer, quantity integer not null default 1, unit_cost numeric, options jsonb, created_at timestamptz not null default now())` + índice em `created_at`, RLS ligado, `revoke all ... from anon, authenticated`.
  - `QUOTE_RETENTION_DAYS = 30`; `saveQuote(userId: string, message: string, outcome: Extract<QuoteOutcome, {status:'ok'}>): Promise<void>` (nunca lança: erro só vai para `console.error`); `purgeOldQuotes(now?: Date): Promise<number>`.
  - `POST /api/admin/quote`, corpo `{ message: string }` → `200` com o `QuoteOutcome`; `400` mensagem ausente/vazia/>4000 caracteres/JSON inválido; `401/403` do `requirePermission`; `429` com `Retry-After`.

- [ ] **Step 1: Write the failing tests.** Rota (mocks no estilo de `app/api/admin/ai/debug-models/__tests__/route.test.ts`): sem permissão → 401/403 e `buildQuote` não chamado; JSON inválido, `message` vazio, `message` com 4001 caracteres → 400; mensagem válida `"42g 3h20"` → 200 com `status 'ok'` e `saveQuote` chamado uma vez; só-link → 200 `needs_data` e `saveQuote` **não** chamado; rate limit negado → 429; `saveQuote` lançando/rejeitando **não** derruba a resposta. Histórico: `saveQuote` corta `input_excerpt` em 500 caracteres; `purgeOldQuotes` apaga com `lt('created_at', agora − 30 dias)` e devolve a contagem.
- [ ] **Step 2: Run** `npx vitest run app/api/admin/quote lib/quote-history.test.ts` → FAIL.
- [ ] **Step 3: Write the migration** conforme a interface acima; rodar `npm run db:check` → passa.
- [ ] **Step 4: Implement** `lib/quote-history.ts` e a rota (permissão `requests.manage`; limite 120/hora por `quote:${user.id}`; `export const runtime = 'nodejs'`). Ler antes a documentação de Route Handlers em `node_modules/next/dist/docs/01-app/`.
- [ ] **Step 5: Wire** `purgeOldQuotes()` em `admin-reminders` com `try/catch` que registra o erro sem interromper os lembretes existentes.
- [ ] **Step 6: Run** `npx vitest run app/api/admin/quote lib/quote-history.test.ts tests/api && npx tsc --noEmit` → PASS.
- [ ] **Step 7: Commit** `feat: add admin quote endpoint with 30-day history`

---

### Task 5: Página "Orçamento rápido"

**Files:**
- Create: `app/dashboard/orcamento/page.tsx`, `app/dashboard/orcamento/page.test.tsx`
- Modify: `components/admin/admin-navigation.ts` (item na mesma seção da Calculadora, linha ~86)

**Interfaces:**
- Consumes: `POST /api/admin/quote` e o tipo `QuoteOutcome` (importar de `@/lib/quote-engine`, só tipos).
- Produces: rota `/dashboard/orcamento`; item de menu `{ href: '/dashboard/orcamento', label: 'Orçamento rápido', description: 'Cole a mensagem do cliente e receba o preço', icon: ReceiptText, permission: 'requests.manage', keywords: 'encomenda orçamento preço cliente whatsapp' }`.

- [ ] **Step 1: Write the failing tests** (Testing Library, `fetch` mockado, padrão de `components/shop/AIHelpWidget.test.tsx`): (a) botão "Calcular" desabilitado com texto vazio; (b) resposta `ok` mostra as 4 opções com `R$ 36,00 · R$ 45,00 · R$ 54,00 · R$ 64,00` e, ao clicar em "Copiar resposta" da opção 2,5×, `navigator.clipboard.writeText` recebe exatamente o `text` daquela opção; (c) resposta `needs_data` mostra o `helpText` e as `notes` (lembrete de licença) e nenhum preço; (d) erro 429/500 mostra mensagem em português, sem quebrar a tela; (e) campo limitado a 4000 caracteres.
- [ ] **Step 2: Run** `npx vitest run app/dashboard/orcamento` → FAIL.
- [ ] **Step 3: Implement** a página (`'use client'`), pensada para celular: textarea grande, botão "Calcular", cartões das 4 opções (preço por unidade, total se quantidade > 1, botão "Copiar resposta"), bloco de "Atenção" com `notes`, e detalhamento de custo recolhível (filamento, energia, desgaste, mão de obra) só para a Helena. Seguir o visual rosa das páginas do dashboard. Adicionar o item de menu.
- [ ] **Step 4: Run** `npx vitest run app/dashboard/orcamento && npx tsc --noEmit && npm run lint` → PASS.
- [ ] **Step 5: Verificação manual** (`npm run dev`, login admin): colar `"Oi! Quanto fica? https://makerworld.com/pt/models/1 quero 3 unidades"` → pede peso e tempo; responder `"42g 3h20 3 unidades"` → 4 preços, total de 3 unidades, texto copiável. Conferir em tela de celular (~390 px).
- [ ] **Step 6: Commit** `feat: add quick quote page to admin dashboard`

---

### Task 6 (condicional): Ler peso e tempo direto do MakerWorld

**Só executar quando a Helena enviar 2 ou 3 links reais de MakerWorld**: o ambiente de desenvolvimento não alcança o site, então a estrutura da página é desconhecida e este plano não pode prescrevê-la.

- [ ] Rodar um teste de reconhecimento (script descartável, fora do repositório) contra os links reais, a partir de um ambiente com acesso, para ver se peso e tempo aparecem no HTML ou em dados embutidos. **Se não aparecerem, parar aqui:** o fluxo "peça peso e tempo" da Task 3 permanece como solução definitiva.
- [ ] Se aparecerem: criar `lib/quote-makerworld.ts` com `isMakerWorldUrl(url: string): boolean` (somente `https:` e host exatamente `makerworld.com` ou `www.makerworld.com`; testes obrigatórios que **rejeitam** `http://makerworld.com`, `https://makerworld.com.evil.com`, `https://evil.com/?u=makerworld.com`, `https://169.254.169.254/`) e `fetchMakerWorldMetrics(url: string): Promise<{ weightGrams: number; hours: number; minutes: number } | null>` com timeout de 5 s, limite de 1,5 MB, sem seguir redirecionamento para outro host e retorno `null` em qualquer falha. Integrar em `buildQuote` via parâmetro opcional (assíncrono) sem quebrar os testes das Tasks 3 e 4. Fixtures com HTML real nos testes; nenhuma chamada de rede nos testes.

---

## Autoavaliação contra o desenho

- §5 fórmula → Task 1 · leitura do texto → Task 2 · saída com 4 markups, prazo e lembrete de licença → Task 3 · registro e retenção de 30 dias → Task 4 · página → Task 5 · leitura do MakerWorld "melhor esforço" → Task 6 (condicional).
- **Desvios do desenho, intencionais:** (1) "parâmetros em configuração" vira uma constante única `QUOTE_DEFAULTS` mais `overrides`; mover para as Configurações da loja fica para depois (YAGNI); (2) sem Gemini nesta etapa: o texto da resposta é de modelo fixo; (3) a limpeza de 30 dias roda no cron diário já existente `admin-reminders`.
- Consistência de nomes: `calculateQuote`/`QuoteResult` (Task 1) → usados em `buildQuote` (Task 3); `QuoteOutcome` (Task 3) → rota (Task 4) e página (Task 5); `saveQuote`/`purgeOldQuotes` (Task 4).
- Fora deste plano (planos próprios, em ordem): fotos padronizadas · segurança restante (inclui o cron `blog-schedule`, que só aceita `POST` enquanto a Vercel chama crons com `GET`) · bot do WhatsApp oficial e entrega do Canal.
