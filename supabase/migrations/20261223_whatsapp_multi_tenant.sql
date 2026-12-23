-- PRIMEFLOW: integração WhatsApp isolada por usuário.
-- A tabela não concede acesso direto a authenticated/anon.
-- Somente Edge Functions com service_role podem ler/escrever tokens cifrados.

create table if not exists public.whatsapp_integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  phone_number_id text not null,
  waba_id text not null,
  display_phone_number text,
  verified_name text,
  token_ciphertext text not null,
  token_iv text not null,
  connection_status text not null default 'connected'
    check (connection_status in ('connected','disconnected','error')),
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (phone_number_id),
  unique (user_id, id)
);

create index if not exists whatsapp_integrations_user_idx
  on public.whatsapp_integrations(user_id);

alter table public.whatsapp_integrations enable row level security;

revoke all on public.whatsapp_integrations from anon, authenticated;
grant all on public.whatsapp_integrations to service_role;

-- Evita que tokens cifrados sejam expostos por acesso direto ao PostgREST.
-- Não cria policies para authenticated ou anon de propósito.

-- contact_id/last_message_at já existem; índice de contato fica só na 1a migration.
-- Regra das functions: UMA integração conectada por usuário (send usa maybeSingle).
create unique index if not exists whatsapp_integrations_one_connected_idx
  on public.whatsapp_integrations(user_id) where connection_status='connected';
