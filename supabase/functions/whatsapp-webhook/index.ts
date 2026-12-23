// Webhook único da Meta: roteia eventos pelo phone_number_id para o dono da integração.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { json } from "../_shared/http.ts";

const OPT_OUT = /\b(parar|pare|sair|descadastrar|remover|não quero|nao quero|stop|cancelar)\b/i;

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function validSignature(raw: string, secret: string, header: string | null) {
  if (!header?.startsWith("sha256=")) return false;
  const hex = header.slice(7);
  if (!/^[a-f0-9]{64}$/i.test(hex)) return false;
  const signature = Uint8Array.from(hex.match(/.{2}/g) || [], byte => parseInt(byte, 16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(raw));
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const expected = Deno.env.get("META_WEBHOOK_VERIFY_TOKEN") || "";
    const got = url.searchParams.get("hub.verify_token") || "";
    const ok = url.searchParams.get("hub.mode") === "subscribe" && !!expected && safeEqual(got, expected);
    return new Response(ok ? (url.searchParams.get("hub.challenge") || "") : "forbidden", { status: ok ? 200 : 403 });
  }
  if (req.method !== "POST") return new Response("method_not_allowed", { status: 405 });
  const raw = await req.text();
  if (raw.length > 1_048_576) return new Response("payload_too_large", { status: 413 });
  const secret = Deno.env.get("META_APP_SECRET") || "";
  if (!secret) return new Response("webhook_not_configured", { status: 503 });
  if (!(await validSignature(raw, secret, req.headers.get("x-hub-signature-256")))) {
    return new Response("invalid_signature", { status: 401 });
  }
  let body: any;
  try { body = JSON.parse(raw); } catch { return new Response("invalid_json", { status: 400 }); }
  if (body.object !== "whatsapp_business_account") return new Response("ignored", { status: 200 });

  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  for (const entry of body.entry || []) for (const change of entry.changes || []) {
    const value = change.value || {};
    const phoneNumberId = String(value.metadata?.phone_number_id || "");
    if (!phoneNumberId) continue;
    const { data: integration } = await supa.from("whatsapp_integrations")
      .select("user_id").eq("phone_number_id", phoneNumberId)
      .eq("connection_status", "connected").maybeSingle();
    if (!integration) continue;
    const userId = integration.user_id;

    for (const m of value.messages || []) {
      const phone = String(m.from || "").replace(/\D/g, "");
      if (!/^\d{10,15}$/.test(phone) || !m.id) continue;
      const normalized = phone.startsWith("55") ? phone : `55${phone}`;
      const { data: contact } = await supa.from("whatsapp_contacts").select("*")
        .eq("user_id", userId).eq("phone_normalized", normalized).maybeSingle();
      if (!contact) continue; // não cria consentimento por receber mensagem
      const textBody = String(m.text?.body || "").slice(0, 4096);

      const { error: inboundError } = await supa.from("whatsapp_messages").insert({
        user_id: userId, contact_id: contact.id, lead_id: contact.lead_id,
        phone: normalized, direction: "inbound", status: "received",
        body: textBody || "[mensagem sem texto]", provider_message_id: String(m.id),
      });
      // A restrição única do provider_message_id torna a repetição do webhook inofensiva.
      if (inboundError && inboundError.code !== "23505") continue;

      const patch: Record<string, unknown> = { last_message_at: new Date().toISOString() };
      if (OPT_OUT.test(textBody)) {
        patch.consent_status = "revoked";
        patch.suppressed_at = new Date().toISOString();
        patch.suppression_reason = "Opt-out recebido via WhatsApp";
      }
      await supa.from("whatsapp_contacts").update(patch)
        .eq("id", contact.id).eq("user_id", userId);
    }

    for (const status of value.statuses || []) {
      const map: Record<string, string> = {
        sent: "sent", delivered: "delivered", read: "read", failed: "failed",
      };
      const mapped = map[String(status.status)];
      if (!mapped || !status.id) continue;
      const timestamp = status.timestamp ? new Date(Number(status.timestamp) * 1000).toISOString() : new Date().toISOString();
      const patch: Record<string, unknown> = {
        status: mapped,
        error_code: status.errors ? JSON.stringify(status.errors).slice(0, 500) : null,
      };
      if (mapped === "sent") patch.sent_at = timestamp;
      if (mapped === "delivered") patch.delivered_at = timestamp;
      if (mapped === "read") patch.read_at = timestamp;
      await supa.from("whatsapp_messages").update(patch)
        .eq("user_id", userId).eq("provider_message_id", String(status.id));
    }
  }
  return new Response("ok", { status: 200 });
});
