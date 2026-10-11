// Elige la implementación según el entorno. Solo servidor.
import { createHash } from "node:crypto";
import { createMemoryStore } from "./memoryStore.ts";
import { createSupabaseStore } from "./supabaseStore.ts";
import type { Store } from "./types.ts";

let store: Store | undefined;

const isProd = () => process.env.NODE_ENV === "production";

export function getStore(): Store {
  if (store) return store;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  const restUrl = process.env.SUPABASE_REST_URL || (url ? `${url.replace(/\/$/, "")}/rest/v1` : "");
  if (restUrl && key) {
    store = createSupabaseStore({ restUrl, key });
  } else {
    if (isProd() && process.env.ALLOW_MEMORY_STORE !== "1") {
      throw new Error("Falta configuración de Supabase en producción");
    }
    store = createMemoryStore();
  }
  return store;
}

/** Hash de la IP con sal: el límite funciona sin guardar la IP. En producción la sal es obligatoria (H-08). */
export function hashIp(ip: string): string {
  const salt = process.env.IP_HASH_SALT;
  if (!salt && isProd() && process.env.ALLOW_MEMORY_STORE !== "1") throw new Error("Falta IP_HASH_SALT en producción");
  return createHash("sha256").update(`${salt || "dev-salt-no-usar-en-produccion"}:${ip}`).digest("hex");
}

/**
 * IP del cliente según el proxy de confianza (A-001 H-01). Nunca el primer valor de x-forwarded-for,
 * que lo decide el cliente.
 * - TRUSTED_PROXY=vercel  → `x-real-ip` (Vercel la fija y sobrescribe; el cliente no puede falsificarla).
 * - TRUSTED_PROXY=nginx   → último salto de `x-forwarded-for` (el que añadió nuestro proxy).
 * - sin proxy (local)     → "local".
 */
let warned = false;
function warnOnce(msg: string) {
  if (warned) return;
  warned = true;
  console.error("AVISO DE CONFIGURACIÓN:", msg);
}

export function clientIp(req: Request): string {
  const mode = process.env.TRUSTED_PROXY;
  if (mode === "vercel") {
    const ip = req.headers.get("x-real-ip")?.trim();
    if (!ip) warnOnce("x-real-ip ausente con TRUSTED_PROXY=vercel: las peticiones comparten límite");
    return ip || "desconocida";
  }
  if (mode === "nginx") {
    const hops = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!hops.length) warnOnce("x-forwarded-for ausente con TRUSTED_PROXY=nginx: las peticiones comparten límite");
    return hops.at(-1) || "desconocida";
  }
  return "local";
}

/** Lee el cuerpo con tope de tamaño (A-001 H-11). Devuelve null si excede. */
export async function readBody(req: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
