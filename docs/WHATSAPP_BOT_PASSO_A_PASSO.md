# Bot de orçamento no WhatsApp: passo a passo para a Helena

Este guia pode ser feito só pelo iPad ou pelo celular. Vá com calma, um passo de cada vez.

**O que o bot faz:** você manda do seu WhatsApp pessoal uma mensagem como `42g 3h20` (peso e tempo da peça) para o número da loja. O bot responde só para você, com o que leu, os 4 preços e 4 textos prontos para copiar e colar para o cliente.

**Regra de ouro:** NUNCA cole senhas, chaves ou tokens em conversas (nem comigo, nem com ninguém). Eles só podem ser colados na tela da Vercel, no passo 5.

> Aviso: a Meta (dona do WhatsApp e do Facebook) muda as telas com frequência. Por isso, aqui eu digo o que procurar ("procure a opção ... no painel do app"), e não o desenho exato da tela. Se algo não estiver igual, procure um nome parecido.

---

## O que NÃO foi confirmado ainda (leia antes de começar)

1. **Coexistência e o Canal do WhatsApp:** ainda não foi confirmado se usar o número da loja com a coexistência (app + sistema ao mesmo tempo) afeta o seu **Canal** do WhatsApp. Antes de conectar, procure na central de ajuda da Meta/WhatsApp ou pergunte ao suporte da Meta. Se o Canal for importante, não conecte até ter essa resposta.
2. **Preço das mensagens da Meta:** os valores que a Meta cobra pelas mensagens enviadas pela API **não foram confirmados**. Antes de usar de verdade, abra a tabela de preços oficial da Meta (procure por "WhatsApp Business Platform pricing" / preços por mensagem) e confira quanto custa uma resposta ao seu número. Não confie em nenhum valor deste guia.

---

## Passo 0: antes de tudo (pré-requisitos)

- O número da loja precisa estar no aplicativo **WhatsApp Business** (o app verde com um "B").
- O aplicativo precisa estar na **versão 2.24.17 ou mais nova**. Para conferir: abra a loja de aplicativos (App Store), procure "WhatsApp Business" e veja se há botão "Atualizar". Se houver, toque nele.
- Tenha em mãos o seu WhatsApp pessoal (o número que vai mandar as mensagens ao bot).

## Passo 1: rodar um pequeno código no Supabase (uma vez só)

Isto cria a "lista de mensagens já respondidas", para o bot nunca responder duas vezes.

1. Entre no Supabase e abra o projeto da loja.
2. No menu, toque em **SQL Editor** e depois em **New Query**.
3. Cole exatamente o texto abaixo (ele vem do arquivo `supabase/migrations/20261204_whatsapp_message_claims.sql`):

```sql
-- Ids de mensagens do WhatsApp já processadas (evita responder duas vezes quando a Meta repete).
-- Guarda somente o id da mensagem: nenhum número, nenhum texto.
create table if not exists public.whatsapp_message_claims (
  message_id text primary key,
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_message_claims_created_at_idx
  on public.whatsapp_message_claims (created_at);

alter table public.whatsapp_message_claims enable row level security;
revoke all privileges on table public.whatsapp_message_claims from anon, authenticated;
```

4. Toque em **Run**. Deve aparecer uma mensagem de sucesso. Rodar de novo não faz mal.

## Passo 2: criar o app na Meta

1. Abra https://developers.facebook.com e entre com sua conta do Facebook.
2. Se pedir, conclua o cadastro como desenvolvedora.
3. Procure a opção de **criar um app** (em "Meus apps").
4. Quando perguntar o tipo, escolha **Business** (Empresa).
5. Dê um nome (por exemplo, "Bot Hellou") e conclua.
6. Dentro do painel do app, procure **adicionar produto** e adicione **WhatsApp**.

## Passo 3: conectar o número da loja (coexistência)

1. No painel do app, na parte do WhatsApp, procure a opção para **adicionar/conectar um número de telefone**.
2. Escolha conectar o número que **já usa o app WhatsApp Business** (isto é a coexistência: o número continua funcionando no app e também no sistema).
3. Siga as instruções na tela. Provavelmente a Meta vai pedir para você abrir o app WhatsApp Business no celular e confirmar a conexão.
4. Lembre do aviso lá em cima sobre o Canal: ainda não foi confirmado se isto o afeta.

## Passo 4: copiar os valores (ficam só com você)

Você vai precisar de 5 valores. Copie cada um e cole direto na Vercel (passo 5). Para não se perder, abra a Vercel numa aba e a Meta em outra.

| Nome na Vercel | O que é | Onde achar |
|---|---|---|
| `WHATSAPP_APP_SECRET` | Segredo do app | No painel do app, procure **Configurações do app** → **Básico** → campo **Chave secreta do app**. Toque em "Mostrar"; a Meta pode pedir sua senha (o nome pode ter mudado; confira na documentação da Meta). |
| `WHATSAPP_PHONE_NUMBER_ID` | ID do número da loja (um número comprido, **não** é o telefone) | No painel do app, na parte do WhatsApp, procure a área de configuração da API ("API Setup" / "Configuração da API") (o nome pode ter mudado; confira na documentação da Meta); o ID do número aparece perto do telefone da loja. |
| `WHATSAPP_ACCESS_TOKEN` | Token de acesso permanente | Veja o passo 4.1 abaixo. |
| `WHATSAPP_VERIFY_TOKEN` | Uma palavra secreta que **você inventa** | Invente uma frase longa e difícil (ex.: três palavras sem sentido e alguns números). Guarde para usar igual no passo 6. |
| `WHATSAPP_OWNER_NUMBER` | Seu WhatsApp pessoal | O seu WhatsApp **PESSOAL** (aquele de onde você encaminha as mensagens para a loja), não o da loja. Escreva 55 + DDD + número, só dígitos, sem espaço, sem `+`, sem parênteses. Exemplo: `5547999999999`. Com ou sem o 9 extra normalmente funciona (o bot aceita os dois). |

### Passo 4.1: token de acesso permanente

Os passos abaixo são um caminho geral (o nome pode ter mudado; confira na documentação da Meta).

O token de teste que aparece na tela é temporário (pode durar poucas horas ou cerca de um dia). Você precisa de um permanente:

1. Abra o **Gerenciador de Negócios** da Meta (business.facebook.com) e procure **Configurações do negócio**.
2. Procure **Usuários** → **Usuários do sistema** e crie um usuário do sistema (papel de administrador).
3. Dê a ele acesso ao seu app, com controle total.
4. Procure a opção **Gerar token**, escolha o seu app e marque as permissões do WhatsApp: procure por `whatsapp_business_messaging` e `whatsapp_business_management`. Escolha a validade **nunca expira**, se existir. Os nomes dessas opções podem ter mudado; confira na documentação da Meta.
5. Copie o token na hora (ele pode não aparecer de novo). Se perder, é só gerar outro.

## Passo 5: colar os valores na Vercel

1. Abra https://vercel.com, entre e toque no projeto da loja.
2. Vá em **Settings** → **Environment Variables**.
3. Para cada uma das 5 variáveis: em "Key" escreva o nome exatamente como na tabela (letras maiúsculas) e em "Value" cole o valor. Toque em **Save**.
   - `WHATSAPP_APP_SECRET`
   - `WHATSAPP_VERIFY_TOKEN`
   - `WHATSAPP_ACCESS_TOKEN`
   - `WHATSAPP_PHONE_NUMBER_ID`
   - `WHATSAPP_OWNER_NUMBER`
4. Depois de salvar as 5, a Vercel precisa **publicar de novo** para valer: vá em **Deployments**, abra o último, toque nos três pontinhos e escolha **Redeploy**.

Para conferir: no painel da loja, abra **Configurações → Saúde dos serviços**. O cartão "Bot do WhatsApp" deve ficar verde. Se ficar amarelo, ele diz quais nomes faltam (nunca mostra os valores).

## Passo 6: ligar o aviso (webhook)

O webhook é o endereço para onde a Meta avisa a loja que chegou mensagem.

1. No painel do app, na parte do WhatsApp, procure a área de **Webhook** (ou "Webhooks") (o nome pode ter mudado; confira na documentação da Meta).
2. Em **URL de retorno** (Callback URL) (o nome pode ter mudado; confira na documentação da Meta), escreva o endereço do seu site seguido do caminho abaixo:

   `https://<domínio-do-site>/api/webhooks/whatsapp`

   Troque `<domínio-do-site>` pelo endereço do seu site, sem barra no final, por exemplo `helloustudio.com.br` (exemplo — troque pelo endereço do seu site).
3. Em **Token de verificação**, escreva a mesma frase que você inventou em `WHATSAPP_VERIFY_TOKEN` (igualzinha).
4. Toque em **Verificar e salvar** (o nome do botão pode ter mudado; confira na documentação da Meta). Se der certo, a Meta aceita. Se der erro, veja a tabela de problemas no fim.
5. Na lista de campos do webhook, procure o campo **messages** e **assine** (marque/ative).

## Passo 7: testar

1. Do seu **WhatsApp pessoal**, mande para o **número da loja**: `42g 3h20`
2. Em alguns segundos, o bot deve responder no seu WhatsApp pessoal com 5 mensagens. A primeira começa com `Li: 42 g · 3h20 · 1 unidade` e traz os 4 preços. Depois chegam 4 textos separados, prontos para encaminhar ao cliente.
3. Teste o "ignorar estranhos": peça a uma pessoa de confiança (que **não** seja você) para mandar uma mensagem ao número da loja. Nada deve ser respondido a ela. Isso é proposital: o bot só conversa com o número do `WHATSAPP_OWNER_NUMBER`, e mensagens de outras pessoas são descartadas sem guardar número nem texto. O atendimento a clientes continua como sempre, pelo app WhatsApp Business.

## Passo 8: antes de usar no dia a dia

- Confira a tabela de preços da Meta (veja o aviso no início). Isto ainda não foi confirmado.
- Se ainda restar dúvida sobre o Canal, resolva antes.

---

## Problemas comuns

| O que aconteceu | O que fazer |
|---|---|
| A Meta não aceita o webhook ("não foi possível verificar") | Confira se a URL está certa (`https://` + domínio + `/api/webhooks/whatsapp`) e se o token de verificação é idêntico ao `WHATSAPP_VERIFY_TOKEN` da Vercel. Confira se fez o **Redeploy** depois de salvar as variáveis. |
| O bot não responde | Confira se o Passo 1 (tabela no Supabase) foi executado: sem essa tabela o bot nunca responde. Veja se o cartão "Bot do WhatsApp" está verde em Saúde dos serviços. Veja se o campo `messages` está assinado. Veja se `WHATSAPP_OWNER_NUMBER` é o seu WhatsApp **pessoal** (o de onde você encaminha), escrito como 55 + DDD + número, só dígitos. Com ou sem o 9 extra normalmente funciona (o bot aceita os dois). |
| Parou de responder depois de um tempo | O token de acesso pode ter expirado. Gere um novo (passo 4.1), troque na Vercel e faça Redeploy. |
| O cartão fica amarelo | Ele lista os nomes que faltam. Adicione-os na Vercel e faça Redeploy. |
| Mandei foto ou áudio | O bot pede que você mande o texto, por exemplo `42g 3h20`. |
| A resposta chegou duas vezes | Se aconteceu logo depois de uma falha no envio, é esperado e não faz mal: o bot tenta de novo e às vezes a mesma resposta aparece duas vezes. Se acontecer toda hora, peça ajuda. |
| Um cliente escreveu e nada aconteceu | É o esperado: o bot ignora quem não é você. |

Se travar em qualquer ponto, anote o nome do passo e o que apareceu na tela (sem copiar chaves!) e peça ajuda.
