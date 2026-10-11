// Permiso para autorizar desde el chat (D-52): solo quien escribió el mensaje con su número puede aceptar,
// durante 30 min. HMAC con clave derivada de IP_HASH_SALT; sin estado en el servidor.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const TTL_MS = 30 * 60_000;
const key = () => createHash("sha256").update(`chat:${process.env.IP_HASH_SALT || "dev-salt-no-usar-en-produccion"}`).digest();
const b64 = (s: string) => Buffer.from(s).toString("base64url");

/** Huella del texto de autorización mostrado: si cambia antes de aceptar, se vuelve a mostrar (A11-10). */
export const consentHash = (t: string) => createHash("sha256").update(t).digest("hex").slice(0, 16);

export function chatToken(messageId: string, consent: string, now = Date.now()): string {
  const payload = b64(`${messageId}.${now + TTL_MS}.${consentHash(consent)}`);
  return `${payload}.${createHmac("sha256", key()).update(payload).digest("base64url")}`;
}

export function verifyChatToken(token: unknown, now = Date.now()): { id: string; consent: string } | null {
  if (typeof token !== "string" || token.length > 300) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const want = Buffer.from(createHmac("sha256", key()).update(payload).digest("base64url"));
  const got = Buffer.from(sig);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const [id, exp, consent] = Buffer.from(payload, "base64url").toString().split(".");
  return /^[0-9a-f-]{36}$/i.test(id ?? "") && Number(exp) > now && /^[0-9a-f]{16}$/.test(consent ?? "") ? { id, consent } : null;
}

/** Código del enlace personal: 10 caracteres [a-z0-9]. */
export function newRefCode(): string {
  const a = "abcdefghijkmnopqrstuvwxyz23456789";
  return Array.from(randomBytes(10), (b) => a[b % a.length]).join("");
}
