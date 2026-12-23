-- PRIMEFLOW — WhatsApp runtime alignment
-- Aplicada no projeto Supabase em 2026-12-23 (migration version 20261223144929).
-- Aditiva: preserva todas as tabelas, políticas e dados WhatsApp já existentes.
alter table public.whatsapp_contacts
  add column if not exists approached_at timestamptz,
  add column if not exists approached_unlocked_at timestamptz;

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

create unique index if not exists whatsapp_integrations_one_connected_idx
  on public.whatsapp_integrations(user_id)
  where connection_status = 'connected';

alter table public.whatsapp_integrations enable row level security;
revoke all on public.whatsapp_integrations from anon, authenticated;
grant all on public.whatsapp_integrations to service_role;

update public.whatsapp_contacts
set suppressed_at = coalesce(suppressed_at, updated_at)
where consent_status = 'revoked' and suppressed_at is null;
