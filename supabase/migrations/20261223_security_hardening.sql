-- PRIMEFLOW 2.0 — Security Hardening (ADITIVA, idempotente; rodar no SQL Editor)
-- Não altera políticas existentes das 7 tabelas; só fecha anon, limita tamanhos
-- e cria auditoria. Impacto: anônimo perde qualquer acesso às tabelas WhatsApp
-- (frontend logado continua igual, via RLS por usuário).
revoke all on public.whatsapp_contacts, public.whatsapp_messages, public.whatsapp_templates from anon;
do $$ begin
  alter table public.whatsapp_contacts add constraint wa_contacts_phone_len check (char_length(phone) between 10 and 15);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.whatsapp_messages add constraint wa_messages_body_len check (body is null or char_length(body) <= 4096);
exception when duplicate_object then null; end $$;
create table if not exists public.security_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event text not null check (char_length(event) <= 80),
  detail text check (detail is null or char_length(detail) <= 500),
  created_at timestamptz not null default now()
);
alter table public.security_audit_log enable row level security;
revoke all on public.security_audit_log from anon;
drop policy if exists security_audit_log_owner on public.security_audit_log;
create policy security_audit_log_owner on public.security_audit_log
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists security_audit_log_insert on public.security_audit_log;
create policy security_audit_log_insert on public.security_audit_log
  for insert to authenticated with check (auth.uid() = user_id);
-- Conferência (rodar e guardar resultado): tabelas sem RLS devem vir vazias
-- select tablename from pg_tables where schemaname='public' and not rowsecurity;
