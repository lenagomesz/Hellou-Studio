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
