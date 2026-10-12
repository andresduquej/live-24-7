// Permiso del upsell (D-44): solo quien acaba de hacer el pedido puede agregarle el producto,
// durante una ventana corta. Firmado con HMAC (clave derivada de IP_HASH_SALT), sin estado en el servidor.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const UPSELL_WINDOW_S = 15 * 60;

function key(): Buffer {
  // A12-07: en producción (también en modo de prueba local) sin sal no se firman permisos.
  if (!process.env.IP_HASH_SALT && process.env.NODE_ENV === "production") throw new Error("falta IP_HASH_SALT");
  return createHash("sha256").update(`upsell:${process.env.IP_HASH_SALT || "dev-salt-no-usar-en-produccion"}`).digest();
}
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url").toString();

export function upsellToken(orderId: string, now = Date.now()): string {
  const payload = b64(`${orderId}.${now + UPSELL_WINDOW_S * 1000}`);
  return `${payload}.${createHmac("sha256", key()).update(payload).digest("base64url")}`;
}

/** Devuelve el id del pedido si el permiso es válido y no venció; si no, null. */
export function verifyUpsellToken(token: unknown, now = Date.now()): string | null {
  if (typeof token !== "string" || token.length > 300) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const want = Buffer.from(createHmac("sha256", key()).update(payload).digest("base64url"));
  const got = Buffer.from(sig);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const [id, exp] = unb64(payload).split(".");
  if (!/^[0-9a-f-]{36}$/i.test(id ?? "") || !(Number(exp) > now)) return null;
  return id;
}
