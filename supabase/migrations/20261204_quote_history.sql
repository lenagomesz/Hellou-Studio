create table if not exists public.quote_history (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references public.users(id) on delete set null,
  input_excerpt text not null,
  weight_grams numeric,
  minutes_total integer,
  quantity integer not null default 1,
  unit_cost numeric,
  options jsonb,
  created_at timestamptz not null default now()
);

create index if not exists quote_history_created_at_idx
  on public.quote_history (created_at);

alter table public.quote_history enable row level security;
revoke all privileges on table public.quote_history from anon, authenticated;
