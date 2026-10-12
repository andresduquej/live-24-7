// Acceso desde la tienda al editor de Live («Configurar en Live ↗», A8), con el formato que la tienda ya envía
// (RESPUESTA-5 §6, D-65) y una confirmación antes de abrir la sesión (A15-02).
//   firma = HMAC-SHA256 hex de «v1|live|<marca>|<sub>|editor|<exp>|<nonce>» con TIENDA_SSO_<CLAVE> (en la tienda se
//   llama LIVE_SSO_SECRETO; distinto del token de pedidos y del HMAC). exp = segundos Unix, a lo sumo 125 s en el futuro.
//   nonce = 22–64 caracteres base64url, de un solo uso (lo registra la ruta).
// La sesión de editor NO se abre al recibir el formulario: queda una sesión PENDIENTE (cookie firmada, 5 min, un solo
// uso) y el comerciante la confirma en una pantalla de Live que muestra la marca y si hay otra sesión abierta.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { revokeSession, sessionExpiry, sessionHash, sessionRole } from "./auth.ts";
import type { Store } from "./types.ts";

export const SSO_MAX_SECONDS = 125;
export const SSO_PENDING_COOKIE = "lv_sso";
export const SSO_PENDING_SECONDS = 300;
export type SsoPending = { brandId: string; marca: string; sub: string; campana: string | null; exp: number; jti: string };
export type SsoForm = { marca: string; sub: string; exp: number; nonce: string; campana: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** HMAC-SHA256 hex de «v1|live|<marca>|<sub>|editor|<exp>|<nonce>». */
export function ssoSignature(secret: string, marca: string, sub: string, exp: string, nonce: string) {
  return createHmac("sha256", secret).update(`v1|live|${marca}|${sub}|editor|${exp}|${nonce}`).digest("hex");
}

/** Secreto del acceso desde la tienda para esa marca (≥ 32 caracteres) o undefined. */
const brandSecret = (env: Record<string, string | undefined>, marca: string) => {
  const s = env[`TIENDA_SSO_${marca.toUpperCase().replace(/-/g, "_")}`];
  return s && s.length >= 32 ? s : undefined;
};
export const ssoConfigured = (env: Record<string, string | undefined> = process.env) =>
  Object.keys(env).some((k) => k.startsWith("TIENDA_SSO_") && (env[k]?.length ?? 0) >= 32);

/** Valida el formulario que envía la tienda. 404 = Live sin acceso configurado; 400 = forma; 401 = firma o plazo. */
export function checkSsoForm(f: URLSearchParams, env: Record<string, string | undefined> = process.env, now = Date.now()): { status: 400 | 401 | 404 } | SsoForm {
  if (!ssoConfigured(env)) return { status: 404 };
  const g = (k: string) => f.get(k) ?? "";
  const marca = g("marca"), sub = g("sub"), exp = g("exp"), nonce = g("nonce"), firma = g("firma").toLowerCase();
  if (g("v") !== "1" || g("aud") !== "live" || g("rol") !== "editor") return { status: 400 };
  if (!/^[a-z0-9_-]{2,40}$/.test(marca) || !/^tienda:[A-Za-z0-9_-]{1,64}$/.test(sub) || !/^\d{9,11}$/.test(exp) ||
      !/^[A-Za-z0-9_-]{22,64}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(firma)) return { status: 400 };
  const secret = brandSecret(env, marca);
  if (!secret) return { status: 401 };
  const want = Buffer.from(ssoSignature(secret, marca, sub, exp, nonce), "hex");
  if (!timingSafeEqual(want, Buffer.from(firma, "hex"))) return { status: 401 };
  const s = Number(exp), t = Math.floor(now / 1000);
  if (s < t || s > t + SSO_MAX_SECONDS) return { status: 401 };
  const c = g("campana");
  return { marca, sub, exp: s, nonce, campana: UUID.test(c) ? c : null };
}

// Sesión pendiente: «<payload base64url>.<HMAC>» con una clave derivada de ADMIN_SESSION_SECRET.
const pendingKey = (secret: string) => createHmac("sha256", secret).update("sso-pendiente").digest();
const mac = (secret: string, payload: string) => createHmac("sha256", pendingKey(secret)).update(payload).digest("base64url");

export function createPending(secret: string, p: Omit<SsoPending, "exp" | "jti">, now = Date.now()): { token: string; jti: string } {
  const jti = randomBytes(16).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ ...p, exp: now + SSO_PENDING_SECONDS * 1000, jti })).toString("base64url");
  return { token: `${payload}.${mac(secret, payload)}`, jti };
}

/** Sesión pendiente válida y vigente, o null. No la gasta: el uso único lo registra la confirmación (jti). */
export function readPending(token: string | undefined, secret: string | undefined, now = Date.now()): SsoPending | null {
  if (!token || !secret || secret.length < 32 || token.length > 1000) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(mac(secret, payload));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString()) as SsoPending;
    if (typeof p.brandId !== "string" || typeof p.marca !== "string" || typeof p.sub !== "string" || typeof p.jti !== "string") return null;
    if (!(typeof p.exp === "number" && p.exp >= now)) return null;
    return { brandId: p.brandId, marca: p.marca, sub: p.sub, campana: typeof p.campana === "string" && UUID.test(p.campana) ? p.campana : null, exp: p.exp, jti: p.jti };
  } catch {
    return null;
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Página HTML mínima del acceso (sin scripts; el CSP global la protege y no se puede enmarcar). */
export function ssoPage(status: number, title: string, body: string, opts: { cookies?: string[]; refresh?: string } = {}): Response {
  // R6 §2 (tienda): con no-referrer el navegador manda Origin: null en el POST de confirmación; same-origin no filtra nada
  // a otros sitios y no depende de la cabecera global de next.config.ts.
  const h = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "same-origin" });
  for (const c of opts.cookies ?? []) h.append("set-cookie", c);
  const refresh = opts.refresh ? `<meta http-equiv="refresh" content="0;url=${esc(opts.refresh)}">` : "";
  return new Response(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${refresh}<title>Live 24-7</title>` +
      `<style>body{font-family:system-ui,sans-serif;margin:0;padding:2rem 1.25rem;color:#111;background:#f6f6f7}main{max-width:30rem;margin:auto;background:#fff;border-radius:14px;padding:1.5rem;box-shadow:0 1px 4px #0002}` +
      `h1{font-size:1.25rem;margin:0 0 .75rem}p{line-height:1.45}.warn{background:#fff4d6;border-radius:10px;padding:.75rem}button,.btn{display:block;width:100%;box-sizing:border-box;font:inherit;font-weight:600;padding:.85rem;border-radius:10px;border:0;margin-top:.75rem;text-align:center;text-decoration:none;cursor:pointer}` +
      `button{background:#e11d48;color:#fff}.btn{background:#eee;color:#111}</style></head><body><main><h1>${esc(title)}</h1>${body}</main></body></html>`,
    { status, headers: h },
  );
}
export const escHtml = esc;

/** A16-01: cierra de verdad la sesión anterior de este navegador ANTES de abrir la del editor: primero en la base (vale
 *  para todas las instancias; un reintento) y solo entonces en memoria. Si la base no responde, no cambia nada y la
 *  ruta no abre la sesión nueva (falla cerrado). Sin sesión válida anterior → nada que revocar. */
export async function revokePrevious(store: Pick<Store, "revokeSessionHash">, prev: string | undefined, secret: string, generation: string): Promise<boolean> {
  if (!prev || !sessionRole(prev, secret, Date.now(), generation)) return true;
  for (let i = 0; i < 2; i++) {
    try {
      await store.revokeSessionHash(sessionHash(prev), new Date(sessionExpiry(prev)));
      revokeSession(prev, secret, generation);
      return true;
    } catch (err) {
      console.error("[sso] no se pudo guardar la revocación de la sesión anterior:", (err as Error).message);
    }
  }
  return false;
}
