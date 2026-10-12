// Acceso del operador: contraseña con scrypt y sesión firmada con HMAC. Solo servidor.
import { createHash, createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt) as (pw: string, salt: string, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1 };

export const SESSION_COOKIE = "lv_admin";
export const SESSION_SECONDS = 8 * 60 * 60; // 8 h (A-001 H-13: ventana menor para un token robado)
/** Sesión de editor de UNA marca, abierta desde el panel de la tienda («Configurar en Live ↗», A8). */
export const EDITOR_SECONDS = 2 * 60 * 60;
export type SessionRole = "admin" | { brandId: string };
const EDITOR_ROLE = /^ed-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|mem-[a-z0-9-]+)$/;

export function hashPassword(password: string, salt = randomBytes(16).toString("hex")): string {
  const key = scryptSync(password, salt, 64, SCRYPT).toString("hex");
  return `scrypt$${salt}$${key}`;
}

/** Asíncrono: no bloquea el servidor mientras calcula (A-001 H-12). */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  if (!stored) return false;
  const [kind, salt, key] = stored.split("$");
  if (kind !== "scrypt" || !salt || !key) return false;
  const got = await scryptAsync(password, salt, 64, SCRYPT);
  const want = Buffer.from(key, "hex");
  return want.length === got.length && timingSafeEqual(got, want);
}

// Sesiones cerradas con "Salir": se rechazan hasta que vencen. En memoria (una instancia);
// para expulsar en todas: cambiar SESSION_EPOCH o la contraseña (A-003 A3-03).
// En globalThis: Next carga este módulo por separado para páginas y para rutas API.
const g = globalThis as unknown as { __lvRevoked?: Map<string, number> };
const revoked = (g.__lvRevoked ??= new Map<string, number>());
const MAX_REVOKED = 1_000;
/** Solo se revocan sesiones VÁLIDAS (A-004: antes cualquier cookie basura llenaba la memoria). */
export function revokeSession(token: string | undefined, secret: string | undefined, generation = "0", now = Date.now()) {
  if (!token || !sessionRole(token, secret, now, generation)) return;
  for (const [t, exp] of revoked) if (exp < now) revoked.delete(t);
  revoked.set(token, now + SESSION_SECONDS * 1000);
  while (revoked.size > MAX_REVOKED) revoked.delete(revoked.keys().next().value as string);
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** Resumen del token para guardarlo (nunca se guarda el token en claro). */
export function sessionHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Caducidad (ms) escrita en un token de sesión ya verificado. */
export function sessionExpiry(token: string): number {
  return Number(token.split(".")[1]) || 0;
}

/** Sesión del operador (admin, 8 h) o del editor de una marca (2 h). */
export function createSession(secret: string, generation = "0", now = Date.now(), role: SessionRole = "admin"): string {
  const r = role === "admin" ? "admin" : `ed-${role.brandId}`;
  if (r !== "admin" && !EDITOR_ROLE.test(r)) throw new Error("marca no válida");
  const secs = role === "admin" ? SESSION_SECONDS : EDITOR_SECONDS;
  const payload = `${r}.${now + secs * 1000}.${generation}.${randomBytes(8).toString("hex")}`;
  return `${payload}.${sign(payload, secret)}`;
}

/** Rol de una sesión válida y vigente, o null. */
export function sessionRole(token: string | undefined, secret: string | undefined, now = Date.now(), generation = "0"): SessionRole | null {
  if (!token || !secret || secret.length < 32 || token.length > 300 || revoked.has(token)) return null;
  const i = token.lastIndexOf(".");
  if (i < 0) return null;
  const payload = token.slice(0, i);
  const mac = Buffer.from(token.slice(i + 1));
  const want = Buffer.from(sign(payload, secret));
  if (mac.length !== want.length || !timingSafeEqual(mac, want)) return null;
  const [role, exp, gen] = payload.split(".");
  if (!(Number(exp) > now) || gen !== generation) return null;
  if (role === "admin") return "admin";
  const m = EDITOR_ROLE.exec(role);
  return m ? { brandId: m[1] } : null;
}

/** Solo el operador (admin). Las sesiones de editor de marca NO pasan por aquí. */
export function verifySession(token: string | undefined, secret: string | undefined, now = Date.now(), generation = "0"): boolean {
  return sessionRole(token, secret, now, generation) === "admin";
}

export function adminConfig() {
  const hash = process.env.ADMIN_PASSWORD_HASH;
  const secret = process.env.ADMIN_SESSION_SECRET;
  // Generación: cambia si cambia la contraseña o SESSION_EPOCH → todas las sesiones anteriores dejan de valer.
  const generation = createHash("sha256").update(`${hash ?? ""}|${process.env.SESSION_EPOCH ?? "0"}`).digest("hex").slice(0, 12);
  return { enabled: Boolean(hash && secret && secret.length >= 32), hash, secret, generation };
}

/**
 * Protección CSRF: las peticiones que cambian algo deben venir de este sitio.
 * Con APP_ORIGIN (recomendado en producción) se compara contra ese origen fijo (A-001 H-16);
 * sin él, contra la cabecera Host.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const o = new URL(origin);
    const expected = process.env.APP_ORIGIN;
    if (expected) return o.origin === new URL(expected).origin;
    const host = req.headers.get("host");
    return Boolean(host) && o.host === host;
  } catch {
    return false;
  }
}

/** ¿La petición llegó por HTTPS? (directo o declarado por el proxy de confianza). */
export function isHttps(req: Request): boolean {
  if (req.url.startsWith("https:")) return true;
  return process.env.TRUSTED_PROXY ? req.headers.get("x-forwarded-proto") === "https" : false;
}

/** CSV seguro: comillas escapadas y sin fórmulas ejecutables en Excel/Sheets. */
export function csvCell(value: unknown): string {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
