// Sesión de medición emitida por el SERVIDOR (A-005 M-01): el cliente ya no elige su sessionId.
// Cookie HttpOnly firmada "uuid.emitidaEn.firma", solo para /api/eventos.
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const EVENT_COOKIE = "lv_s";
export const EVENT_SESSION_SECONDS = 12 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function key(): Buffer {
  // Derivada de IP_HASH_SALT (obligatoria en producción, ver instrumentation.ts).
  return createHash("sha256").update(`eventos:${process.env.IP_HASH_SALT || "dev-salt-no-usar-en-produccion"}`).digest();
}
const sign = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url");

export function issueEventSession(now = Date.now()): { id: string; token: string } {
  const id = randomUUID();
  const payload = `${id}.${Math.floor(now / 1000)}`;
  return { id, token: `${payload}.${sign(payload)}` };
}

/** Devuelve el id de sesión si la cookie es auténtica y no ha vencido; si no, null. */
export function readEventSession(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [id, issued, sig] = parts;
  if (!UUID.test(id) || !/^\d{1,12}$/.test(issued)) return null;
  const expected = Buffer.from(sign(`${id}.${issued}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const age = now / 1000 - Number(issued);
  return age >= -60 && age < EVENT_SESSION_SECONDS ? id : null;
}
