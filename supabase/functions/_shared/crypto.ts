const encoder = new TextEncoder();

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}
async function encryptionKey() {
  const raw = Deno.env.get("WA_CREDENTIALS_ENCRYPTION_KEY") || "";
  const bytes = decodeBase64(raw);
  if (bytes.length !== 32) throw new Error("WA_CREDENTIALS_ENCRYPTION_KEY deve ser Base64 de 32 bytes");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function encryptSecret(plain: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey();
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(plain));
  return { ciphertext: encodeBase64(new Uint8Array(encrypted)), iv: encodeBase64(iv) };
}
export async function decryptSecret(ciphertext: string, iv: string) {
  const key = await encryptionKey();
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decodeBase64(iv) }, key, decodeBase64(ciphertext)
  );
  return new TextDecoder().decode(decrypted);
}
