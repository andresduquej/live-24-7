// Dominio propio del live por marca (D-59). La tienda lo configura desde su sección «🔴 Live»; Live lo sirve solo
// cuando el DNS demuestra que la marca controla el dominio (TXT _live247.<dominio> = live247-verificacion=<código>).
// En un dominio de marca solo se ven los lives de esa marca; el panel queda únicamente en el dominio principal.
import { randomBytes } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import type { Store } from "./types.ts";

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

/** Nombre de dominio limpio (sin protocolo, ruta ni puerto) o null si no es válido para un live. */
export function normalizeDomain(input: unknown, mainHost = mainDomain()): string | null {
  if (typeof input !== "string") return null;
  let d = input.trim().toLowerCase();
  if (!d || d.length > 300) return null;
  d = d.replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
  if (d.length > 253 || /^\d+(\.\d+){3}$/.test(d)) return null; // sin IP
  const parts = d.split(".");
  if (parts.length < 2 || !parts.every((p) => LABEL.test(p)) || !/^[a-z]{2,24}$/.test(parts[parts.length - 1])) return null;
  if (d === "localhost" || d.endsWith(".local") || (mainHost && (d === mainHost || d.endsWith("." + mainHost)))) return null;
  return d;
}

/** Host del dominio principal (APP_ORIGIN), donde viven el panel y todos los lives. */
export function mainDomain(): string {
  try {
    return new URL(process.env.APP_ORIGIN ?? "").hostname.toLowerCase();
  } catch {
    return "";
  }
}

export const newDomainToken = () => randomBytes(16).toString("hex");
export const txtName = (domain: string) => `_live247.${domain}`;
export const txtValue = (token: string) => `live247-verificacion=${token}`;

/** Registros que la marca debe crear en su DNS. El destino del CNAME depende del despliegue (LIVE_DNS_TARGET). */
export function dnsInstructions(domain: string, token: string, env: Record<string, string | undefined> = process.env) {
  return [
    { tipo: "CNAME", nombre: domain, valor: env.LIVE_DNS_TARGET || (/^[\d.]+$/.test(mainDomain()) ? "" : mainDomain()) || "(pendiente: lo define el despliegue)" },
    { tipo: "TXT", nombre: txtName(domain), valor: txtValue(token) },
  ];
}

type Resolve = (name: string) => Promise<string[][]>;

/** ¿El TXT de verificación está publicado? Un fallo de DNS cuenta como «todavía no». */
export async function dnsVerified(domain: string, token: string, resolve: Resolve = resolveTxt): Promise<boolean> {
  try {
    const recs = await Promise.race([
      resolve(txtName(domain)),
      new Promise<string[][]>((_, rej) => setTimeout(() => rej(new Error("dns")), 4000)),
    ]);
    return recs.some((chunks) => chunks.join("") === txtValue(token));
  } catch {
    return false;
  }
}

// Caché del mapa dominio → marca (60 s): cada página del live lo consulta.
const cache = new Map<string, { brandId: string | null; at: number }>();
export function clearDomainCache() {
  cache.clear();
}

/** Marca dueña del host si es un dominio de marca verificado; null = dominio principal (o desconocido). */
export async function brandForHost(store: Store, host: string | null | undefined): Promise<string | null> {
  const h = normalizeDomain((host ?? "").split(",")[0], "");
  if (!h || h === mainDomain()) return null;
  const hit = cache.get(h);
  if (hit && Date.now() - hit.at < 60_000) return hit.brandId;
  let brandId: string | null = null;
  try {
    brandId = await store.brandByDomain(h);
  } catch {
    brandId = hit?.brandId ?? null;
  }
  cache.set(h, { brandId, at: Date.now() });
  return brandId;
}

/** Origen público para los enlaces de una marca: su dominio verificado o el principal. */
export async function publicOrigin(store: Store, brandId: string): Promise<string> {
  try {
    const d = await store.brandDomain(brandId);
    if (d?.domain && d.verifiedAt) return `https://${d.domain}`;
  } catch {}
  return (process.env.APP_ORIGIN ?? "").replace(/\/$/, "");
}
