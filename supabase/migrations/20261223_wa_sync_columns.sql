-- PRIMEFLOW — schema canônico WhatsApp (conferido no banco real 2026-12-23)
-- JÁ EXISTEM e são os nomes oficiais (NÃO criar duplicados):
--   contacts: phone, phone_normalized, consent_status (authorized/revoked),
--     consent_origin/at/evidence, suppressed_at, suppression_reason,
--     last_message_at, lead_id
--   messages: contact_id, lead_id, phone, direction (inbound/outbound),
--     status (queued/sent/delivered/read/received/failed), body,
--     provider_message_id, error_code, idempotency_key
-- NÃO existem e NÃO devem ser criados: suppressed, suppressed_reason,
--   meta_message_id, error, client_key, last_inbound_at, template_name.
-- Só adiciona o que falta + índices únicos da idempotência concorrente.
alter table public.whatsapp_contacts add column if not exists approached_at timestamptz;
alter table public.whatsapp_contacts add column if not exists approached_unlocked_at timestamptz;
create unique index if not exists whatsapp_messages_idempotency_idx
  on public.whatsapp_messages(user_id, idempotency_key)
  where idempotency_key is not null;
create unique index if not exists whatsapp_messages_provider_idx
  on public.whatsapp_messages(provider_message_id)
  where provider_message_id is not null;
create index if not exists whatsapp_contacts_user_phone_norm_idx
  on public.whatsapp_contacts(user_id, phone_normalized);
create index if not exists whatsapp_messages_contact_idx
  on public.whatsapp_messages(user_id, contact_id, direction, created_at desc);
update public.whatsapp_contacts
set suppressed_at = coalesce(suppressed_at, updated_at)
where consent_status = 'revoked' and suppressed_at is null;
