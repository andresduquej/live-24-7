// Acceso del operador: contraseña con scrypt y sesión firmada con HMAC. Solo servidor.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "lv_admin";
const SESSION_MS = 12 * 60 * 60 * 1000;

export function hashPassword(password: string, salt = randomBytes(16).toString("hex")): string {
  const key = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt$${salt}$${key}`;
}

export function verifyPassword(password: string, stored: string | undefined): boolean {
  if (!stored) return false;
  const [kind, salt, key] = stored.split("$");
  if (kind !== "scrypt" || !salt || !key) return false;
  const got = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(key, "hex");
  return want.length === got.length && timingSafeEqual(got, want);
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSession(secret: string, now = Date.now()): string {
  const payload = `admin.${now + SESSION_MS}.${randomBytes(8).toString("hex")}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySession(token: string | undefined, secret: string | undefined, now = Date.now()): boolean {
  if (!token || !secret || secret.length < 32) return false;
  const i = token.lastIndexOf(".");
  if (i < 0) return false;
  const payload = token.slice(0, i);
  const mac = Buffer.from(token.slice(i + 1));
  const want = Buffer.from(sign(payload, secret));
  if (mac.length !== want.length || !timingSafeEqual(mac, want)) return false;
  const [role, exp] = payload.split(".");
  return role === "admin" && Number(exp) > now;
}

export function adminConfig() {
  const hash = process.env.ADMIN_PASSWORD_HASH;
  const secret = process.env.ADMIN_SESSION_SECRET;
  return { enabled: Boolean(hash && secret && secret.length >= 32), hash, secret };
}

/** Protección CSRF: las peticiones que cambian algo deben venir de este mismo sitio. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** CSV seguro: comillas escapadas y sin fórmulas ejecutables en Excel/Sheets. */
export function csvCell(value: unknown): string {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
