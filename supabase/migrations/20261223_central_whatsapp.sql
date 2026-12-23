-- PRIMEFLOW 2.0 — Central WhatsApp (migração ADITIVA; não altera tabelas/RLS existentes)
-- Rodar no SQL Editor do Supabase. Tokens Meta NUNCA vão nestas tabelas nem no frontend:
-- ficam só nos Secrets das Edge Functions.
create table if not exists public.whatsapp_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  phone text not null,
  consent_status text not null default 'unauthorized'
    check (consent_status in ('unauthorized','authorized','revoked')),
  consent_origin text,
  consent_at timestamptz,
  phone_normalized text,
  consent_evidence text,
  suppressed_at timestamptz,
  suppression_reason text,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, phone)
);
create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  phone text not null,
  direction text not null check (direction in ('inbound','outbound')),
  status text not null default 'queued'
    check (status in ('queued','sent','delivered','read','received','failed')),
  body text,
  contact_id uuid references public.whatsapp_contacts(id) on delete set null,
  provider_message_id text unique,
  error_code text,
  idempotency_key text,
  created_at timestamptz not null default now()
);
create table if not exists public.whatsapp_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  language text not null default 'pt_BR',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  unique (user_id, name, language)
);
create index if not exists whatsapp_contacts_user_idx on public.whatsapp_contacts(user_id);
create index if not exists whatsapp_messages_user_idx on public.whatsapp_messages(user_id, created_at desc);
alter table public.whatsapp_contacts enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_templates enable row level security;
-- Isolamento por usuário (mesmo padrão das 7 tabelas existentes)
do $$ declare t text; begin
  foreach t in array array['whatsapp_contacts','whatsapp_messages','whatsapp_templates'] loop
    execute format('drop policy if exists %I on public.%I', t||'_owner', t);
    execute format('create policy %I on public.%I for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t||'_owner', t);
  end loop;
end $$;
-- Webhook grava via service_role (Edge Function), que ignora RLS por design;
-- o frontend só lê/escreve as próprias linhas com a publishable key + JWT do usuário.
