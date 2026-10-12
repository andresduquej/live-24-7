// Firma de los avisos de la tienda hacia Live (supresión; v1.1 estados): HMAC-SHA256 hex de «<X-Fecha>.<cuerpo>»
// con el secreto de la marca (TIENDA_HMAC_<CLAVE>). X-Fecha: ISO-8601 o segundos Unix, ±5 min.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_WINDOW_MS = 5 * 60_000;

export function sign(secret: string, fecha: string, body: string): string {
  return createHmac("sha256", secret).update(`${fecha}.${body}`).digest("hex");
}

export function fechaOk(fecha: string | null, now = Date.now()): boolean {
  if (!fecha || fecha.length > 40) return false;
  const t = /^\d{9,11}$/.test(fecha) ? Number(fecha) * 1000 : Date.parse(fecha);
  return Number.isFinite(t) && Math.abs(now - t) <= SIGNATURE_WINDOW_MS;
}

/** Busca la marca cuyo secreto valida la firma. */
export function matchBrand(
  brands: { id: string; storeKey: string }[],
  firma: string | null,
  fecha: string,
  body: string,
  env: Record<string, string | undefined> = process.env,
): { id: string; storeKey: string } | null {
  if (!firma || !/^[0-9a-f]{64}$/i.test(firma)) return null;
  const got = Buffer.from(firma.toLowerCase(), "hex");
  for (const b of brands) {
    const secret = env[`TIENDA_HMAC_${b.storeKey.toUpperCase()}`];
    if (!secret || secret.length < 16) continue;
    if (timingSafeEqual(got, Buffer.from(sign(secret, fecha, body), "hex"))) return b;
  }
  return null;
}

export const sigHash = (firma: string) => createHash("sha256").update(firma.toLowerCase()).digest("hex");

/** Texto firmado de un GET de la tienda: la ruta con su consulta, SIN el método (RESPUESTA-5 §1 retiró A3). */
export const getSigned = (u: URL) => `${u.pathname}${u.search}`;
