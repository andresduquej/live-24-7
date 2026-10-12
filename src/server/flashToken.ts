// Permiso de la oferta con cuenta regresiva (D-60, modo «precio»): el servidor fija para cada visitante cuándo
// termina su oferta y lo firma (HMAC con clave derivada de IP_HASH_SALT). Sin permiso válido, o vencido, el pedido
// se cobra con el precio de después. Quien borra su navegador recibe una cuenta nueva (como cualquier visitante nuevo).
// A15-01: el permiso queda ligado al visitante que lo pidió: lleva el hash de una cookie HttpOnly aleatoria (`lv_o`)
// y el pedido exige esa misma cookie. Compartir el permiso (o copiarlo de otro navegador) no sirve sin la cookie.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const FLASH_GRACE_MS = 2 * 60_000; // tiempo para terminar de llenar el formulario
export const VISITOR_COOKIE = "lv_o";
/** Dura más que el permiso guardado en el navegador (24 h) y se renueva con cada permiso nuevo. */
export const VISITOR_SECONDS = 25 * 3600;
const VISITOR = /^[A-Za-z0-9_-]{43}$/;

function key(): Buffer {
  if (!process.env.IP_HASH_SALT && process.env.NODE_ENV === "production") throw new Error("falta IP_HASH_SALT");
  return createHash("sha256").update(`flash:${process.env.IP_HASH_SALT || "dev-salt-no-usar-en-produccion"}`).digest();
}

/** Valor nuevo de la cookie del visitante: 32 bytes al azar. */
export const newVisitorId = (): string => randomBytes(32).toString("base64url");

/** Cabecera Set-Cookie: HttpOnly (el permiso que ve el navegador no basta), solo /api, SameSite=Lax. */
export const visitorCookie = (v: string, secure: boolean): string =>
  `${VISITOR_COOKIE}=${v}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${VISITOR_SECONDS}${secure ? "; Secure" : ""}`;

/** Cookie del visitante desde la cabecera Cookie, o null si falta o no tiene la forma esperada. */
export function readVisitor(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === VISITOR_COOKIE) {
      const v = part.slice(i + 1).trim();
      return VISITOR.test(v) ? v : null;
    }
  }
  return null;
}

const visitorHash = (v: string) => createHash("sha256").update(`oferta-visitante:${v}`).digest("base64url");

export function flashToken(campaignId: string, endsAt: number, visitor: string): string {
  if (!VISITOR.test(visitor)) throw new Error("visitante no válido");
  const payload = Buffer.from(`${campaignId}.${endsAt}.${visitorHash(visitor)}`).toString("base64url");
  return `${payload}.${createHmac("sha256", key()).update(payload).digest("base64url")}`;
}

/** Fin de la oferta firmado para esa campaña y ese visitante, o null si el permiso no es válido. */
export function verifyFlashToken(token: unknown, campaignId: string, visitor: string | null | undefined): number | null {
  if (typeof token !== "string" || token.length > 300 || !visitor || !VISITOR.test(visitor)) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const want = createHmac("sha256", key()).update(payload).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const [id, ends, vh] = Buffer.from(payload, "base64url").toString().split(".");
  const n = Number(ends);
  if (id !== campaignId || !Number.isFinite(n) || !vh) return null;
  const a = Buffer.from(vh), b = Buffer.from(visitorHash(visitor));
  return a.length === b.length && timingSafeEqual(a, b) ? n : null;
}

/** ¿Vale todavía el precio del live? (con margen para terminar el formulario) */
export const flashActive = (token: unknown, campaignId: string, visitor: string | null | undefined, now = Date.now()) => {
  const ends = verifyFlashToken(token, campaignId, visitor);
  return ends !== null && now <= ends + FLASH_GRACE_MS;
};
