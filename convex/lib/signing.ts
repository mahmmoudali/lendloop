/**
 * Request signing shared by both directions of the n8n integration.
 *
 *   signature = hex(HMAC-SHA256(secret, `${timestamp}.${purpose}.${body}`))
 *
 * - The timestamp is signed, so a captured request expires.
 * - The purpose names the operation, so a signature made for one endpoint is
 *   useless on another.
 * - The raw body is signed, before any JSON parsing.
 */
export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const SIGNATURE_HEADER = "x-lendloop-signature";
export const MAX_CLOCK_SKEW_SECONDS = 5 * 60;

const encoder = new TextEncoder();

function importKey(secret: string, usage: "sign" | "verify") {
  if (secret.length < 32) {
    throw new Error("Signing secrets must be at least 32 characters long.");
  }
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

function hexToBytes(hex: string) {
  if (!/^[0-9a-f]{64}$/.test(hex)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function signedHeaders(
  secret: string,
  purpose: string,
  body: string,
  now = Date.now(),
): Promise<Record<string, string>> {
  const timestamp = String(Math.floor(now / 1000));
  const signature = await crypto.subtle.sign(
    "HMAC",
    await importKey(secret, "sign"),
    encoder.encode(`${timestamp}.${purpose}.${body}`),
  );
  return {
    [TIMESTAMP_HEADER]: timestamp,
    [SIGNATURE_HEADER]: Array.from(new Uint8Array(signature), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join(""),
  };
}

export async function verifySignature(
  secret: string,
  purpose: string,
  body: string,
  headers: Headers,
  now = Date.now(),
): Promise<boolean> {
  const timestamp = headers.get(TIMESTAMP_HEADER) ?? "";
  const signature = hexToBytes(headers.get(SIGNATURE_HEADER) ?? "");
  if (!/^\d{10}$/.test(timestamp) || !signature) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_CLOCK_SKEW_SECONDS) {
    return false;
  }
  // subtle.verify compares in constant time.
  return await crypto.subtle.verify(
    "HMAC",
    await importKey(secret, "verify"),
    signature,
    encoder.encode(`${timestamp}.${purpose}.${body}`),
  );
}
