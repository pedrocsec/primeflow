// Envio Cloud API por integração pertencente ao usuário autenticado.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { decryptSecret } from "../_shared/crypto.ts";
import { getBearer, json } from "../_shared/http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json({});
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const jwt = getBearer(req);
  if (!jwt) return json({ error: "unauthorized" }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "server_not_configured" }, 503);
  const db = createClient(url, serviceKey);
  const { data: authData, error: authError } = await db.auth.getUser(jwt);
  if (authError || !authData.user) return json({ error: "invalid_session" }, 401);
  const userId = authData.user.id;

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }
  const to = String(body.to || "").replace(/\D/g, "");
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const template = body.template && typeof body.template === "object" ? body.template : null;
  const leadId = body.leadId ? String(body.leadId) : null;
  const clientKey = typeof body.idempotencyKey === "string" &&
    /^[A-Za-z0-9_-]{8,128}$/.test(body.idempotencyKey) ? body.idempotencyKey : null;

  if (!/^\d{10,15}$/.test(to) || (!message && !template) || (!clientKey)) {
    return json({ error: "invalid_payload_or_missing_idempotency_key" }, 400);
  }
  if (message.length > 4096) return json({ error: "message_too_long" }, 400);

  let safeLeadId: string | null = null;
  if (leadId) {
    const { data: lead } = await db.from("leads").select("id")
      .eq("id", leadId).eq("user_id", userId).maybeSingle();
    if (!lead) return json({ error: "lead_not_owned_by_user" }, 403);
    safeLeadId = lead.id;
  }

  const { data: integration } = await db.from("whatsapp_integrations")
    .select("*").eq("user_id", userId).eq("connection_status", "connected").maybeSingle();
  if (!integration) return json({ error: "whatsapp_not_connected" }, 409);

  const normalized = to.startsWith("55") ? to : `55${to}`;
  const { data: contact } = await db.from("whatsapp_contacts").select("*")
    .eq("user_id", userId).eq("phone_normalized", normalized).maybeSingle();
  if (!contact || contact.consent_status !== "authorized" || contact.suppressed_at) {
    return json({ error: "consent_missing_or_contact_suppressed" }, 403);
  }

  // Verifica janela de 24h pelo último inbound registrado no histórico.
  const { data: inbound } = await db.from("whatsapp_messages").select("created_at")
    .eq("user_id", userId).eq("contact_id", contact.id).eq("direction", "inbound")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  const inWindow = inbound?.created_at &&
    Date.now() - new Date(inbound.created_at).getTime() < 24 * 60 * 60 * 1000;

  const graphVersion = Deno.env.get("META_GRAPH_API_VERSION") || "v26.0";
  if (!/^v\\d+\\.0$/.test(graphVersion)) return json({ error: "invalid_graph_api_version" }, 503);
  let accessToken: string;
  try { accessToken = await decryptSecret(integration.token_ciphertext, integration.token_iv); }
  catch {
    return json({ error: "credential_decryption_failed" }, 503);
  }

  let payload: any;
  let bodyForHistory = message;
  if (template) {
    const name = String(template.name || "");
    const language = String(template.language || "pt_BR");
    if (!/^[a-z0-9_]{1,512}$/.test(name)) return json({ error: "invalid_template_name" }, 400);
    // O status local do CRM não é prova de aprovação na Meta: consulta a fonte oficial.
    const templateUrl = new URL(`https://graph.facebook.com/${graphVersion}/${integration.waba_id}/message_templates`);
    templateUrl.searchParams.set("name", name);
    templateUrl.searchParams.set("fields", "name,status,language");
    const templateResponse = await fetch(templateUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const templateResult = await templateResponse.json().catch(() => ({}));
    const approved = templateResponse.ok && (templateResult.data || []).some((t: any) =>
      t.name === name && t.status === "APPROVED" && t.language === language);
    if (!approved) return json({ error: "template_not_approved_by_meta" }, 403);
    payload = { messaging_product: "whatsapp", to: normalized, type: "template",
      template: { name, language: { code: language } } };
    bodyForHistory = `[template:${name}]`;
  } else {
    if (!inWindow) return json({ error: "outside_24h_window_template_required" }, 422);
    payload = { messaging_product: "whatsapp", to: normalized, type: "text", text: { body: message } };
  }

  // Reserva idempotente ANTES da chamada externa. A chave única no banco
  // impede dois retries concorrentes de criarem dois envios.
  const { data: reservation, error: reserveError } = await db.from("whatsapp_messages").insert({
    user_id: userId, contact_id: contact.id, lead_id: safeLeadId,
    phone: normalized, direction: "outbound", body: bodyForHistory,
    status: "queued", idempotency_key: clientKey,
  }).select("id").single();

  if (reserveError) {
    const { data: prior } = await db.from("whatsapp_messages").select("id,status,provider_message_id,phone,body")
      .eq("user_id", userId).eq("idempotency_key", clientKey).maybeSingle();
    if (prior) {
      // Mesma chave com payload diferente = conflito, nunca reenvia.
      if (prior.phone !== normalized || prior.body !== bodyForHistory)
        return json({ error: "idempotency_key_reused_with_different_payload" }, 409);
      // Concorrente ainda processando: não chama a Meta de novo.
      if (prior.status === "queued")
        return json({ ok: false, deduplicated: true, status: "queued" }, 409);
      return json({ ok: ["sent","delivered","read"].includes(prior.status),
        id: prior.provider_message_id, deduplicated: true, status: prior.status }, 200);
    }
    return json({ error: "could_not_reserve_message" }, 409);
  }

  const dailyCap = Math.max(1, Math.min(1000, Number(Deno.env.get("WA_DAILY_CAP") || "100")));
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await db.from("whatsapp_messages").select("id", { count: "exact", head: true })
    .eq("user_id", userId).eq("direction", "outbound").gte("created_at", since);
  if ((count || 0) > dailyCap) {
    await db.from("whatsapp_messages").update({ status: "failed", error_code: "daily_cap" }).eq("id", reservation.id);
    return json({ error: "daily_send_limit_reached" }, 429);
  }

  let response: Response;
  try {
    response = await fetch(`https://graph.facebook.com/${graphVersion}/${integration.phone_number_id}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    await db.from("whatsapp_messages").update({ status: "failed", error_code: "meta_unreachable" }).eq("id", reservation.id);
    return json({ error: "meta_unreachable" }, 502);
  }
  const result = await response.json().catch(() => ({}));
  const providerId = result?.messages?.[0]?.id || null;
  if (response.ok && providerId) {
    await db.from("whatsapp_messages").update({
      status: "sent", provider_message_id: providerId, sent_at: new Date().toISOString(),
    }).eq("id", reservation.id);
    await db.from("whatsapp_contacts").update({
      last_message_at: new Date().toISOString(),
    }).eq("id", contact.id).eq("user_id", userId);
    await db.from("security_audit_log").insert({
      user_id: userId, event_type: "whatsapp_sent", resource_type: "whatsapp_message",
      resource_id: reservation.id, details: { provider_message_id: providerId },
    });
    return json({ ok: true, id: providerId, status: "sent" });
  }

  await db.from("whatsapp_messages").update({
    status: "failed", error_code: String(result?.error?.code || "meta_send_failed"),
  }).eq("id", reservation.id);
  await db.from("security_audit_log").insert({
    user_id: userId, event_type: "whatsapp_send_failed", resource_type: "whatsapp_message",
    resource_id: reservation.id, details: { meta_error: result?.error?.code || "unknown" },
  });
  return json({ error: result?.error?.message || "meta_rejected_message" }, 502);
});
