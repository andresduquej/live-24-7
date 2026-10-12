// Dominio propio del live por marca (D-59, correcciones A-014). La tienda lo configura desde su sección «🔴 Live».
// Fases: pendiente_dns (TXT _live247.<dominio> = live247-verificacion=<código>) → pendiente_https (el dominio ya
// apunta a Live con certificado válido: se comprueba pidiendo https://<dominio>/api/dominio/eco) → activo.
// Solo un dominio ACTIVO se sirve y se usa en enlaces. En un dominio de marca solo se ven los lives de esa marca;
// el panel queda únicamente en el dominio principal. Cualquier otro host → 404 (A14-02).
import { randomBytes } from "node:crypto";
import { lookup, resolveTxt } from "node:dns/promises";
import { lookup as lookupCb, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { domainToASCII } from "node:url";
import type { BrandDomain, Store } from "./types.ts";

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD = /^([a-z]{2,24}|xn--[a-z0-9-]{1,59})$/;
export const PENDING_DAYS = 7; // un dominio sin verificar caduca (A14-01)
export const FAIL_HOURS = 24; // un dominio verificado sin TXT durante este tiempo se desactiva (A14-01)

/** Nombre de dominio limpio en ASCII (sin protocolo, ruta ni puerto; IDN → punycode) o null si no sirve. */
export function normalizeDomain(input: unknown, mainHost = mainDomain()): string | null {
  if (typeof input !== "string") return null;
  let d = input.trim().toLowerCase();
  if (!d || d.length > 300) return null;
  d = d.replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
  if (/[^\x00-\x7f]/.test(d)) d = domainToASCII(d); // A14-11: dominios con tildes o ñ
  if (!d || d.length > 253 || /^\d+(\.\d+){3}$/.test(d)) return null; // sin IP
  const parts = d.split(".");
  if (parts.length < 2 || !parts.every((p) => LABEL.test(p)) || !TLD.test(parts[parts.length - 1])) return null;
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

/** Host de la cabecera, en minúsculas y sin puerto ni punto final. */
export function hostOf(raw: string | null | undefined): string {
  const h = (raw ?? "").split(",")[0].trim().toLowerCase();
  return (h.startsWith("[") ? h.replace(/\]:\d+$/, "]") : h.replace(/:\d+$/, "")).replace(/\.$/, "");
}

/** ¿Es el dominio principal? APP_ORIGIN, LIVE_EXTRA_HOSTS (lista) y, fuera de producción, localhost. Sin base. */
export function isMainHost(raw: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const h = hostOf(raw);
  if (!h) return false;
  let main = "";
  try {
    main = new URL(env.APP_ORIGIN ?? "").hostname.toLowerCase();
  } catch {}
  const extra = (env.LIVE_EXTRA_HOSTS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if ((main && h === main) || extra.includes(h)) return true;
  return env.NODE_ENV !== "production" && (h === "localhost" || h === "127.0.0.1" || h === "[::1]");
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

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("tiempo")), ms))]);

type Resolve = (name: string) => Promise<string[][]>;

/** ¿El TXT de verificación está publicado? Un fallo de DNS cuenta como «todavía no». */
export async function dnsVerified(domain: string, token: string, resolve: Resolve = resolveTxt): Promise<boolean> {
  try {
    const recs = await withTimeout(resolve(txtName(domain)), 4000);
    return recs.some((chunks) => chunks.join("") === txtValue(token));
  } catch {
    return false;
  }
}

/** ¿Dirección no pública? (privada, bucle, reservada, documentación o túneles hacia IPv4). Solo se permite IPv4
 *  pública e IPv6 de unidifusión global (2000::/3), sin 6to4 ni prefijos de documentación (A15). */
export function privateAddress(ip: string): boolean {
  const a = ip.toLowerCase();
  if (a.includes(":")) {
    const first = parseInt(a.split(":")[0] || "0", 16);
    if (!(first >= 0x2000 && first <= 0x3fff)) return true; // ::1, ::ffff:, 64:ff9b::, fc00::/7, fe80::/10, fec0::…
    return a.startsWith("2002:") || a.startsWith("2001:db8:") || a.startsWith("2001:0db8:") || /^2001:0?:/.test(a); // 6to4, docs, Teredo
  }
  const p = a.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [x, y, z] = p;
  return (
    x === 0 || x === 10 || x === 127 || x >= 224 ||
    (x === 100 && y >= 64 && y <= 127) || (x === 169 && y === 254) || (x === 172 && y >= 16 && y <= 31) ||
    (x === 192 && y === 168) || (x === 192 && y === 0 && (z === 0 || z === 2)) || (x === 198 && (y === 18 || y === 19)) ||
    (x === 198 && y === 51 && z === 100) || (x === 203 && y === 0 && z === 113)
  );
}

type Lookup = (host: string) => Promise<{ address: string }[]>;
type Fetch = (url: string, init: RequestInit) => Promise<Response>;
export type DomainDeps = { resolve?: Resolve; lookup?: Lookup; fetch?: Fetch; now?: number };

/** Resolución para la conexión misma: si alguna dirección no es pública, la conexión no se abre. Así no hay hueco
 *  entre comprobar y conectar (DNS rebinding, A15). */
export function safeLookup(
  hostname: string,
  options: object,
  cb: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
) {
  lookupCb(hostname, { all: true }, (err, addrs) => {
    if (err) return cb(err, "");
    if (!addrs.length || addrs.some((a) => privateAddress(a.address))) return cb(Object.assign(new Error("dirección no pública"), { code: "EPRIVATE" }), "");
    if ((options as { all?: boolean }).all) return cb(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  });
}

/** GET https://<dominio>/api/dominio/eco con la resolución segura, sin redirecciones, 5 s y respuesta ≤ 2 KB. */
function ecoRequest(domain: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: domain, servername: domain, port: 443, path: "/api/dominio/eco", method: "GET", lookup: safeLookup as never, timeout: 5000, headers: { accept: "application/json" } },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => {
          body += c;
          if (body.length > 2048) req.destroy(new Error("respuesta grande"));
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on("timeout", () => req.destroy(new Error("tiempo")));
    req.on("error", reject);
    req.end();
  });
}

/** ¿https://<dominio> ya llega a Live con certificado válido? (A14-03) */
export async function httpsReady(domain: string, deps: DomainDeps = {}): Promise<boolean> {
  try {
    let status: number, body: unknown;
    if (deps.fetch || deps.lookup) {
      // Pruebas: dependencias inyectadas.
      const addrs = await withTimeout((deps.lookup ?? ((h: string) => lookup(h, { all: true })))(domain), 4000);
      if (!addrs.length || addrs.some((a) => privateAddress(a.address))) return false;
      const res = await (deps.fetch ?? fetch)(`https://${domain}/api/dominio/eco`, { redirect: "manual", signal: AbortSignal.timeout(5000), cache: "no-store" });
      status = res.status;
      body = status === 200 ? await res.json() : null;
    } else {
      const res = await withTimeout(ecoRequest(domain), 8000);
      status = res.status;
      body = status === 200 ? JSON.parse(res.body) : null;
    }
    if (status !== 200) return false;
    const d = body as { app?: string; host?: string };
    return d.app === "live247" && d.host === domain;
  } catch {
    return false;
  }
}

// Mapa dominio activo → marca, compartido por todo el proceso (globalThis: rutas y páginas usan el mismo, A14-04).
// Una sola consulta por periodo para todos los hosts: un host inventado no genera consultas ni memoria (A14-05).
type DomainMap = { at: number; map: Map<string, string> };
const G = globalThis as { __lvDomains?: DomainMap; __lvDomainsLoad?: Promise<DomainMap> };
const TTL_MS = 30_000;
const STALE_MS = 5 * 60_000; // si la base falla, se usa el mapa anterior hasta 5 min; después, error (nunca «principal»)

export function clearDomainCache() {
  G.__lvDomains = undefined;
}

async function domainMap(store: Store): Promise<Map<string, string>> {
  const cur = G.__lvDomains;
  if (cur && Date.now() - cur.at < TTL_MS) return cur.map;
  G.__lvDomainsLoad ??= store
    .activeDomains()
    .then((list) => (G.__lvDomains = { at: Date.now(), map: new Map(list.map((d) => [d.domain, d.brandId])) }))
    .finally(() => (G.__lvDomainsLoad = undefined));
  try {
    return (await G.__lvDomainsLoad).map;
  } catch (e) {
    if (cur && Date.now() - cur.at < STALE_MS) return cur.map;
    throw e;
  }
}

export type HostKind = { kind: "main" } | { kind: "brand"; brandId: string } | { kind: "unknown" };

/** Qué es el host: dominio principal, dominio activo de una marca o desconocido (→ 404). Si la base falla, lanza. */
export async function resolveHost(store: Store, raw: string | null | undefined): Promise<HostKind> {
  if (isMainHost(raw)) return { kind: "main" };
  const h = hostOf(raw);
  const brandId = h ? (await domainMap(store)).get(h) : undefined;
  return brandId ? { kind: "brand", brandId } : { kind: "unknown" };
}

/** Origen público para los enlaces de una marca: su dominio ACTIVO o el principal (A14-03). */
export async function publicOrigin(store: Store, brandId: string): Promise<string> {
  try {
    const d = await store.brandDomain(brandId);
    if (d?.domain && d.activeAt) return `https://${d.domain}`;
  } catch {}
  return (process.env.APP_ORIGIN ?? "").replace(/\/$/, "");
}

const expired = (d: BrandDomain, now: number) => !d.verifiedAt && now - Date.parse(d.setAt) > PENDING_DAYS * 86_400_000;

/** Avanza las fases de un dominio (lo usan el GET de la tienda y el barrido). Devuelve el estado resultante. */
export async function advanceDomain(store: Store, brandId: string, d: BrandDomain, deps: DomainDeps = {}): Promise<BrandDomain> {
  const now = deps.now ?? Date.now();
  const iso = new Date(now).toISOString();
  if (!d.verifiedAt) {
    if (expired(d, now)) return d; // caducado: la tienda debe registrarlo de nuevo
    if (!(await dnsVerified(d.domain, d.token, deps.resolve))) return d;
    if (!(await store.patchDomain(brandId, d.domain, { verifiedAt: iso, failAt: null }))) return { ...d, taken: true }; // ya es de otra marca
    d = { ...d, verifiedAt: iso, failAt: null };
  } else {
    // Re-verificación: si el TXT desaparece 24 h seguidas, el dominio se desactiva (A14-01).
    if (!(await dnsVerified(d.domain, d.token, deps.resolve))) {
      const failAt = d.failAt ?? iso;
      if (now - Date.parse(failAt) > FAIL_HOURS * 3600_000) {
        const back = { verifiedAt: null, activeAt: null, failAt: null, setAt: iso };
        await store.patchDomain(brandId, d.domain, back);
        clearDomainCache();
        return { ...d, ...back };
      }
      if (!d.failAt) await store.patchDomain(brandId, d.domain, { failAt });
      d = { ...d, failAt };
    } else if (d.failAt) {
      await store.patchDomain(brandId, d.domain, { failAt: null });
      d = { ...d, failAt: null };
    }
  }
  if (d.verifiedAt && !d.activeAt && (await httpsReady(d.domain, deps))) {
    await store.patchDomain(brandId, d.domain, { activeAt: iso });
    clearDomainCache();
    d = { ...d, activeAt: iso };
  }
  return d;
}

/** Estado que ve la tienda. */
export function domainView(d: (BrandDomain & { taken?: boolean }) | null, now = Date.now()) {
  if (!d) return { dominio: null, estado: "sin_dominio", dns: [], url: null };
  const estado = d.activeAt ? "activo" : d.verifiedAt ? "pendiente_https" : d.taken ? "dominio_en_uso" : expired(d, now) ? "caducado" : "pendiente_dns";
  return {
    dominio: d.domain,
    estado,
    verificado: d.verifiedAt,
    activo: d.activeAt,
    alerta: d.failAt ? `No encontramos el registro TXT desde ${d.failAt}; si sigue así ${FAIL_HOURS} h, el dominio se desactiva` : null,
    dns: dnsInstructions(d.domain, d.token),
    url: d.activeAt ? `https://${d.domain}` : null,
  };
}

/** Barrido periódico: verifica pendientes, activa los que ya responden por https y re-verifica los verificados. */
export async function sweepDomains(store: Store, deps: DomainDeps = {}) {
  let n = 0;
  for (const d of await store.domainsToCheck(PENDING_DAYS)) {
    try {
      await advanceDomain(store, d.brandId, d, deps);
      n++;
    } catch (e) {
      console.warn("[dominios] barrido:", (e as Error).message);
    }
  }
  return n;
}

export function startDomainSync(getStore: () => Store) {
  const g = globalThis as { __lvDomSync?: boolean };
  if (g.__lvDomSync) return;
  g.__lvDomSync = true;
  const loop = () => void sweepDomains(getStore()).catch((e) => console.warn("[dominios] ciclo:", (e as Error).message));
  setTimeout(loop, 60_000).unref?.();
  setInterval(loop, 15 * 60_000).unref?.();
}
