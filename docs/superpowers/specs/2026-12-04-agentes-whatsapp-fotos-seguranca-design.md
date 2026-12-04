# Agentes Hellou Studio: orçamento no WhatsApp, fotos padronizadas e segurança

Data: 2026-12-04 · Status: **decisões da Helena incorporadas (2026-12-04)**

## 1. Por que isso existe

A Hellou vende pouco pelo site; a maior parte das vendas é por encomenda, no WhatsApp.
O site funciona como vitrine. Três dores, ditas pela Helena:

1. **Orçamento lento.** Cliente manda um link (MakerWorld, etc.) perguntando "quanto fica?" e responder
   exige abrir a calculadora, achar peso e tempo e escrever a resposta.
2. **Fotos que não convencem.** Muitos produtos têm uma só foto, com fundo de IA que muda de tom de rosa
   de produto para produto, e "fica na cara que é IA". As fotos originais (sem fundo de IA) **não existem mais**.
3. **Site seguro** e que chame a atenção.

## 2. Metas, não-metas e antimetas

**Metas**
- Orçamento em segundos a partir de uma mensagem encaminhada no WhatsApp, com texto de resposta pronto.
- Toda foto de produto com o **mesmo fundo rosa**; no mínimo **3 fotos reais** por produto.
- Entrega diária do conteúdo do Canal do WhatsApp com o mínimo de trabalho manual.
- Corrigir as falhas de segurança confirmadas e deixar a documentação de segurança verdadeira.
- Custo próximo de zero.

**Não-metas**
- Postar sozinho no Canal do WhatsApp (a API oficial não permite; ver §6).
- Conectar o WhatsApp **pessoal** (não existe forma oficial).
- Conversar com clientes: o bot fala **só com a Helena**.
- Gerar fotos de ângulos inventados por IA como padrão.

**Antimetas (falha mesmo que "funcione")**
- O bot mandar preço ou qualquer coisa a um cliente sem a Helena aprovar.
- Algum número desconhecido conseguir usar o bot ou gastar cota de IA.
- Foto publicada sem aprovação, ou original sobrescrito sem backup.
- Banir ou colocar em risco o número comercial ou o Canal.

## 3. Abordagens consideradas

| Abordagem | Resultado |
|---|---|
| 1. Telegram + chat no dashboard (grátis, sem Meta) | Descartada como destino; vira **a primeira etapa de teste** (chat no dashboard) |
| **2. WhatsApp oficial (Cloud API), número dedicado** | **Escolhida pela Helena** |
| 3. Biblioteca não oficial no WhatsApp | Descartada: risco de banimento, viola termos, exige servidor 24h |

Escolha da Helena: **opção 2**.

## 4. Visão geral

```
Cliente --WhatsApp--> Helena --encaminha--> [Número do bot Hellou]
                                                  | webhook
                                                  v
                                     /api/webhooks/whatsapp  (valida assinatura, só aceita o número da Helena)
                                                  v
                                       Motor de orçamento (código)
                                                  v
                          resposta ao WhatsApp da Helena: preço + texto pronto para copiar
```

O **motor de orçamento é independente do canal**: o mesmo código atende a página de chat no dashboard
(primeira entrega, testável sem a Meta) e o WhatsApp (segunda entrega).

## 5. Agente de orçamento (encomendas)

**Entrada:** texto encaminhado, que pode conter link e/ou medidas, por exemplo `42g 3h20`.

**Cálculo:** a fórmula já usada em `app/dashboard/calculadora/page.tsx`, extraída para `lib/quote-pricing.ts`
(hoje ela mora dentro de um componente React e não é reutilizável):
filamento (R$/kg, padrão 120) + energia (220 W × R$ 0,85/kWh) + desgaste (R$ 2,50/h) + preparo (15 min × R$ 10/h),
mais 10% de falha; preço = custo × markup (calculadora oferece 2,0 / 2,5 / 3,0 / 3,5), mínimo R$ 15, arredondado
pela função `arredondarPreco` existente. Taxa do Mercado Pago informada separadamente (PIX 0,99%, débito 1,99%, crédito 4,99%).
Os parâmetros ficam em configuração e não no código.

**Dados que faltam:** se a mensagem tiver só um link, o agente tenta ler peso e tempo da página (**somente** host
`makerworld.com`, com limite de tempo/tamanho, contra SSRF). Se falhar, responde pedindo `peso + tempo` do fatiador.
Leitura da página é "melhor esforço": precisa ser testada com páginas reais antes de prometer.

**Saída:** as 4 opções de preço da calculadora (markup 2,0 / 2,5 / 3,0 / 3,5), prazo padrão do site (`DEFAULT_PRODUCTION_LEAD_TIME`),
e um texto de resposta ao cliente pronto para copiar, mais o **lembrete de licença comercial** quando houver link.

**IA:** o preço é sempre calculado por código. O Gemini (cota diária pequena e compartilhada) é opcional e só
para suavizar o texto de resposta; se a cota estiver pausada, usa um modelo de texto fixo. Nunca inventa números.

**Registro:** cada orçamento é salvo (entrada resumida, valores, data) para histórico e conferência.
Dados do cliente encaminhados são minimizados e apagados após 30 dias (ajustável).

## 6. Canal WhatsApp (entrega diária)

- O sistema **já** gera rascunhos (foto + legenda + preço real + link) e avisa no dashboard
  (`lib/whatsapp-channel.ts`, cron `whatsapp-channel`). **Isso continua.**
- A API oficial **não publica em Canais**; a publicação continua sendo um toque da Helena.
- Novidade: o bot entrega o rascunho no WhatsApp da Helena para ela publicar do celular.
- **Restrição da Meta:** o bot só envia mensagem livre dentro de **24h depois que a Helena escreveu para ele**.
  Fora dessa janela, só mensagem-modelo aprovada (e provavelmente paga). Decisão desta versão: a Helena manda
  um "oi" ao bot por dia e recebe os posts do dia; o aviso no dashboard e o e-mail existente continuam como reserva.
  Mensagem-modelo proativa fica como evolução, se o custo valer.

## 7. Fotos

**Padrão visual:** um único rosa de marca, definido em configuração. Medição das 9 fotos da coleção Bubble:
tons de `#f6bfd2` a `#fbadd0`, com degradês de até 15/255 entre cantos. Padrão adotado: **`#FBAECD`** (mediana), configurável; ver §10.

**Estúdio padronizador** (dashboard, roda no navegador da Helena, sem custo de servidor):
1. Helena envia uma foto real (celular).
2. O navegador recorta o produto e compõe sobre o rosa fixo, com sombra suave e margem padrão.
3. Ela compara antes/depois e aprova. **A foto original é sempre guardada** (lição: as originais anteriores se perderam).
4. Só então a foto entra na galeria do produto.

**Fotos existentes:** ferramenta de reprocesso em lote, produto a produto: recorta o produto da imagem atual
(com fundo de IA), recompõe no rosa padrão e mostra para aprovação. A qualidade depende da borda feita pela IA;
nada é trocado sem aprovação, e a versão anterior fica como backup.

**3 fotos reais por produto:** só a Helena pode tirar. O sistema entrega:
- painel "cobertura de fotos": produtos com menos de 3 fotos reais, em ordem de prioridade (mais vistos primeiro);
- roteiro curto de fotografia com celular (frente, 45°, detalhe/uso; luz de janela; fundo liso);
- upload no celular que já cai no padronizador.

**Geração de ângulos por IA** (`/dashboard/product-photos`): permanece como está (decisão da Helena, §10).

**Recorte de fundo, escolha técnica (do construtor):** modelo com **licença comercial permissiva** (por exemplo
U²-Net/MODNet sob Apache-2.0), rodando no navegador. **Não** usar modelos com licença não comercial nem bibliotecas
AGPL sem avaliação. A licença exata é verificada antes de adotar.

## 8. Segurança

| Item | Ação |
|---|---|
| `debug-models` público | **Feito** (commit na branch `claude/wizardly-clarke-oo5gdd`) |
| HTML do blog renderizado sem limpeza | Sanitizar no servidor com lista de tags permitidas (não só trocar termos) |
| CSP com `'unsafe-inline'` em scripts | Migrar para CSP com nonce, **primeiro em modo Report-Only**; conferir Mercado Pago e Meta Pixel; ler a documentação do Next.js em `node_modules/next/dist/docs/` antes de mexer |
| `SECURITY_AUDIT.md` desatualizado (cita Stripe, 2FA "pendente", "sem dangerouslySetInnerHTML") | Reescrever com o estado real |
| Novo webhook do WhatsApp | Validar `X-Hub-Signature-256`, aceitar só o número da Helena, rejeitar mensagens repetidas (idempotência), limite de uso, erros sem vazar detalhes |
| Rota `_old_escaped_id_backup` | Inofensiva (protegida e inacessível); remover como limpeza opcional |

## 9. Entregas, em ordem

1. **Motor de orçamento + chat no dashboard.** Sem dependência externa; já útil.
2. **Padronizador de fotos + painel de cobertura.** A Helena começa a fotografar em paralelo.
3. **Segurança restante** (blog, CSP em Report-Only, documentação).
4. **Bot no WhatsApp oficial** (depende do número dedicado e da aprovação da Meta) **e entrega do Canal**.

Cada entrega vem com testes, passa em `npm run quality`, e **nada é publicado em produção sem a Helena fazer o merge**.

## 10. Decisões da Helena (resolvidas)

1. **Markup:** mostrar as quatro opções da calculadora (2,0× / 2,5× / 3,0× / 3,5×) em cada orçamento; ela escolhe.
2. **Número do bot:** ela só tem o **número da loja** (o mesmo que aparece no site, configurado em
   `Configurações → Loja`). Não tem número novo. Caminho: **coexistência** da Meta, em que o número
   continua no app WhatsApp Business e passa a aceitar também a Cloud API. Condições a confirmar antes de ligar:
   - a loja usa o app **WhatsApp Business** nesse número (versão 2.24.17 ou superior);
   - o cadastro de coexistência não afeta o **Canal** (verificar na documentação da Meta);
   - mensagens enviadas pela API seguem a tabela de preços da Meta (as do app continuam gratuitas).
   Como todas as mensagens de clientes para esse número passam a chegar ao webhook, o sistema **só processa as
   mensagens vindas do WhatsApp pessoal da Helena** e **descarta sem gravar** qualquer outra.
3. **Rosa da marca:** a Helena delegou. Padrão = o rosa já presente nas capas do catálogo (`#FBAECD`), em uma
   única configuração. Antes de aplicar em todos os produtos, mostrar prévia lado a lado para ela aprovar.
   (Cores de interface do site: `--store-primary #ec4899`, `--store-secondary #f97316`.)
3b. **Gerador de ângulos por IA:** **permanece como está** (sem esconder). A recomendação de usar fotos reais continua,
   mas o recurso não é alterado.

## 11. Riscos conhecidos

- Custo do WhatsApp oficial: regras de preço mudam; confirmar na tabela da Meta para o Brasil antes de ligar em produção.
- Leitura de página do MakerWorld pode não funcionar de forma estável.
- Recorte sobre fotos com fundo de IA pode deixar bordas imperfeitas.
- Cota diária do Gemini é pequena e compartilhada; o design não depende dela para nada crítico.
