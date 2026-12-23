// Conexão manual por usuário: recebe token da Cloud API por HTTPS,
// valida-o na Meta e armazena-o cifrado no banco. Nunca retorna o token.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { encryptSecret } from "../_shared/crypto.ts";
import { getBearer, json } from "../_shared/http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json({});
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "method_not_allowed" }, 405);

  const jwt = getBearer(req);
  if (!jwt) return json({ error: "unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "server_not_configured" }, 503);

  const admin = createClient(url, serviceKey);
  const { data: authData, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !authData.user) return json({ error: "invalid_session" }, 401);

  if (req.method === "GET") {
    const { data: current, error } = await admin.from("whatsapp_integrations")
      .select("phone_number_id,display_phone_number,verified_name,connection_status,connected_at")
      .eq("user_id", authData.user.id).eq("connection_status", "connected").maybeSingle();
    if (error) return json({ error: "connection_status_unavailable" }, 503);
    return json({ connected: !!current, connection: current || null });
  }

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }
  const accessToken = String(body.accessToken || "");
  const phoneNumberId = String(body.phoneNumberId || "");
  const wabaId = String(body.wabaId || "");
  if (!accessToken || accessToken.length > 8192 ||
      !/^\d{5,30}$/.test(phoneNumberId) || !/^\d{5,30}$/.test(wabaId)) {
    return json({ error: "invalid_connection_data" }, 400);
  }

  // Valida que o token consiga consultar o número informado.
  const graphVersion = Deno.env.get("META_GRAPH_API_VERSION") || "v26.0";
  if (!/^v\\d+\\.0$/.test(graphVersion)) return json({ error: "invalid_graph_api_version" }, 503);
  const metaResponse = await fetch(
    `https://graph.facebook.com/${graphVersion}/${phoneNumberId}?fields=id,display_phone_number,verified_name`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const metaData = await metaResponse.json().catch(() => ({}));
  if (!metaResponse.ok || String(metaData.id) !== phoneNumberId) {
    return json({ error: "meta_token_or_phone_number_invalid" }, 422);
  }
  const phoneListResponse = await fetch(
    `https://graph.facebook.com/${graphVersion}/${wabaId}/phone_numbers?fields=id&limit=100`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const phoneList = await phoneListResponse.json().catch(() => ({}));
  if (!phoneListResponse.ok ||
      !(phoneList.data || []).some((item: any) => String(item.id) === phoneNumberId)) {
    return json({ error: "phone_number_not_owned_by_waba" }, 422);
  }

  let encrypted: { ciphertext: string; iv: string };
  try { encrypted = await encryptSecret(accessToken); }
  catch { return json({ error: "server_encryption_not_configured" }, 503); }
  const { ciphertext, iv } = encrypted;

  // Assina o app aos eventos do WABA; sem isso, respostas reais não chegam ao webhook.
  const subscriptionResponse = await fetch(
    `https://graph.facebook.com/${graphVersion}/${wabaId}/subscribed_apps`,
    { method: "POST", headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const subscriptionData = await subscriptionResponse.json().catch(() => ({}));
  if (!subscriptionResponse.ok ||
      !(subscriptionData.success === true || subscriptionData.success === "true")) {
    return json({ error: "meta_webhook_subscription_failed" }, 422);
  }

  // Não permite que um usuário tome posse de um número já conectado por outra conta.
  const { data: existing, error: lookupError } = await admin.from("whatsapp_integrations")
    .select("user_id").eq("phone_number_id", phoneNumberId).maybeSingle();
  if (lookupError) return json({ error: "connection_lookup_failed" }, 503);
  if (existing && existing.user_id !== authData.user.id) {
    return json({ error: "phone_number_already_linked" }, 409);
  }

  // Uma conectada por usuário: desconecta as anteriores (sem apagar histórico).
  const { error: disconnectError } = await admin.from("whatsapp_integrations")
    .update({ connection_status: "disconnected" })
    .eq("user_id", authData.user.id).eq("connection_status", "connected")
    .neq("phone_number_id", phoneNumberId);
  if (disconnectError) return json({ error: "could_not_rotate_connection" }, 503);
  const { error } = await admin.from("whatsapp_integrations").upsert({
    user_id: authData.user.id,
    phone_number_id: phoneNumberId,
    waba_id: wabaId,
    display_phone_number: metaData.display_phone_number || null,
    verified_name: metaData.verified_name || null,
    token_ciphertext: ciphertext,
    token_iv: iv,
    connection_status: "connected",
    updated_at: new Date().toISOString(),
  }, { onConflict: "phone_number_id" });

  if (error) return json({ error: "could_not_save_connection" }, 500);
  return json({
    ok: true,
    connected: true,
    displayPhoneNumber: metaData.display_phone_number || null,
    verifiedName: metaData.verified_name || null,
  });
});
