// Elige la implementación según el entorno. Solo servidor.
import { createHash } from "node:crypto";
import { createMemoryStore } from "./memoryStore.ts";
import { createSupabaseStore } from "./supabaseStore.ts";
import type { Store } from "./types.ts";

let store: Store | undefined;

export function getStore(): Store {
  if (store) return store;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  const restUrl = process.env.SUPABASE_REST_URL || (url ? `${url.replace(/\/$/, "")}/rest/v1` : "");
  if (restUrl && key) {
    store = createSupabaseStore({ restUrl, key });
  } else {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_MEMORY_STORE !== "1") {
      throw new Error("Falta configuración de Supabase en producción");
    }
    store = createMemoryStore();
  }
  return store;
}

/** Hash de la IP con sal: el límite funciona sin guardar la IP. */
export function hashIp(ip: string): string {
  const salt = process.env.IP_HASH_SALT || "dev-salt-no-usar-en-produccion";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}
