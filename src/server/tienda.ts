// Cliente de la tienda (Vendure) — contrato integracion-live-v1 (§5) + RESPUESTA-TIENDA-v1 (B1–B9).
// Solo servidor. Red interna: TIENDA_URL (p. ej. http://api:3000). Token por marca: TIENDA_TOKEN_<CLAVE>.
import { createHash } from "node:crypto";
import { legalText } from "../lib/experience.ts";
import { parseCatalog, type CatalogProduct } from "../lib/catalog.ts";
import daneCodes from "../data/dane.json" with { type: "json" };
import { skuFor, type ProductOptions } from "../lib/pricing.ts";
import type { IntegrationContext } from "./types.ts";
import { sign as signBody } from "./tiendaSignature.ts";

type Fetch = typeof fetch;
const DANE = daneCodes as Record<string, string>;
export const daneCode = (departamento: string, municipio: string) => DANE[`${departamento}|${municipio}`] ?? null;

export type TiendaConfig = { url: string; token: string; key: string };

/** Configuración de una marca integrada; null si falta la URL o el token (la marca sigue sin integrar). */
export function tiendaConfig(storeKey: string | null | undefined, env: Record<string, string | undefined> = process.env): TiendaConfig | null {
  if (!storeKey || !/^[a-z0-9_]{2,30}$/.test(storeKey)) return null;
  const url = env.TIENDA_URL?.replace(/\/$/, "");
  const token = env[`TIENDA_TOKEN_${storeKey.toUpperCase()}`];
  if (!url || !token || !allowedUrl(url)) return null;
  return { url, token, key: storeKey };
}

/** https siempre; http solo hacia hosts internos (red del compose, local o privados) — contrato §5.1 (A10-18). */
export function allowedUrl(u: string): boolean {
  let x: URL;
  try {
    x = new URL(u);
  } catch {
    return false;
  }
  if (x.protocol === "https:") return true;
  if (x.protocol !== "http:") return false;
  const h = x.hostname;
  return /^[a-z][a-z0-9-]{0,40}$/.test(h) /* nombre de servicio del compose, p. ej. «api» */ || h === "localhost" ||
    /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
}

// ── Cuerpo del pedido (§5.2 + desglose de RESPUESTA-LIVE-v1) ─────────────────────────────────
export class MissingSkuError extends Error {}

export function buildOrderBody(ctx: IntegrationContext): Record<string, unknown> {
  const o = ctx.order;
  const opts: ProductOptions = ctx.options;
  const hasVariants = opts.sizes.length > 0 || opts.colors.length > 0;
  const units = hasVariants && o.items.length ? o.items : Array.from({ length: o.quantity }, () => ({ size: "", color: "" }));
  const lines = new Map<string, { sku: string; cantidad: number; variante: string; upsell?: boolean }>();
  for (const it of units) {
    const sku = skuFor(opts, it.size, it.color);
    if (!sku) throw new MissingSkuError(`Falta el SKU de ${[it.size, it.color].filter(Boolean).join(" · ") || "el producto"}`);
    const l = lines.get(sku);
    if (l) l.cantidad++;
    else lines.set(sku, { sku, cantidad: 1, variante: [it.size, it.color].filter(Boolean).join(" · ") });
  }
  const lineas: Record<string, unknown>[] = [...lines.values()];
  if (o.upsellCop && o.upsellName) {
    if (!ctx.upsellSku) throw new MissingSkuError(`Falta el SKU del upsell (${o.upsellName})`);
    lineas.push({ sku: ctx.upsellSku, cantidad: 1, variante: "", upsell: true });
  }
  const packCop = o.priceCop * o.quantity - o.discountCop;
  return {
    lineas,
    ...(o.quantity > 1 ? { paquete: { nombre: o.discountCop > 0 ? `Pack x${o.quantity}` : `${o.quantity} unidades`, cantidad: o.quantity } } : {}),
    cliente: { nombre: o.nombres, whatsapp: o.telefono.replace(/\D/g, "").slice(-10), correo: o.correo || null },
    direccion: {
      departamento: o.departamento, municipio: o.municipio, codigoDane: o.daneCode ?? daneCode(o.departamento, o.municipio),
      direccion: o.direccion, complemento: o.complemento ?? "",
    },
    pago: "contra_entrega",
    totalEsperadoCOP: o.totalCop,
    desglose: { paqueteCOP: packCop, recargosTallaCOP: o.extrasCop ?? 0, upsellCOP: o.upsellCop ?? 0 },
    consentimiento: {
      texto: o.consent?.text ?? "", version: o.consentStoreVersion ?? o.consent?.version ?? "", aceptadoEn: o.consent?.at ?? o.createdAt,
      medio: "live-24-7", mercadeo: false,
    },
    origen: { canal: "live", pedidoLive: o.code, "campaña": ctx.slug, "campañaId": o.campaignId },
  };
}

// ── Llamadas ─────────────────────────────────────────────────────────────────────────────────
export type PostResult =
  | { kind: "ok"; code: string; totalCop: number | null; estado: string | null }
  | { kind: "total_distinto"; totalCop: number | null }
  | { kind: "clave_reutilizada" }
  | { kind: "politica_desactualizada" }
  | { kind: "rechazado"; error: string; detalle: string }
  | { kind: "auth" }
  | { kind: "temporal"; why: string };

const short = (v: unknown, n = 120) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").slice(0, n) : "");
const asInt = (v: unknown) => (v !== null && v !== "" && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 2_147_483_647 ? Number(v) : null);

export async function postOrder(cfg: TiendaConfig, idempotencyKey: string, body: Record<string, unknown>, f: Fetch = fetch, timeoutMs = 8000): Promise<PostResult> {
  let res: Response;
  try {
    res = await f(`${cfg.url}/integracion/live/pedidos`, {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.token}`, "idempotency-key": idempotencyKey, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
    });
  } catch (e) {
    return { kind: "temporal", why: (e as Error).name === "TimeoutError" ? "tiempo agotado" : "sin conexión" };
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 200 || res.status === 201) {
    if (typeof data.codigo !== "string" || !data.codigo) return { kind: "temporal", why: "respuesta sin código" };
    return { kind: "ok", code: short(data.codigo, 60), totalCop: asInt(data.totalCOP), estado: normEstado(data.estado) };
  }
  if (res.status === 409) return data.error === "clave_reutilizada" ? { kind: "clave_reutilizada" } : { kind: "total_distinto", totalCop: asInt(data.totalCOP) };
  if (res.status === 422) {
    if (data.error === "politica_desactualizada") return { kind: "politica_desactualizada" };
    return { kind: "rechazado", error: short(data.error, 40) || "datos", detalle: short(data.detalle) };
  }
  if (res.status === 401 || res.status === 403) return { kind: "auth" };
  return { kind: "temporal", why: `HTTP ${res.status}` };
}

export type StoreOrderState = { code: string | null; estado: string | null; totalCop: number | null; guia: string | null; transportadora: string | null; rastreo: string | null };

export async function getOrderState(cfg: TiendaConfig, idempotencyKey: string, f: Fetch = fetch, timeoutMs = 8000): Promise<StoreOrderState | "no_existe" | "auth" | null> {
  try {
    const res = await f(`${cfg.url}/integracion/live/pedidos/${encodeURIComponent(idempotencyKey)}`, {
      headers: { authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(timeoutMs), redirect: "error",
    });
    if (res.status === 404) return "no_existe";
    if (res.status === 401 || res.status === 403) return "auth";
    if (!res.ok) return null;
    const d = (await res.json()) as Record<string, unknown>;
    const url = typeof d.rastreo === "string" && /^https:\/\/[^\s]{4,490}$/.test(d.rastreo) ? d.rastreo : null;
    return {
      code: short(d.codigo, 60) || null, estado: normEstado(d.estado), totalCop: asInt(d.totalCOP),
      guia: short(d.guia, 60) || null, transportadora: short(d.transportadora, 60) || null, rastreo: url,
    };
  } catch {
    return null;
  }
}

const normEstado = (v: unknown) => (typeof v === "string" && /^[a-z_]{2,30}$/.test(v) ? v : null);
/** B5: estados finales; cualquier otro (o desconocido) no es final. */
export const FINAL_STORE_STATES = ["entregado", "rechazado", "cancelado"];

// ── Política de datos de la tienda (B1), en caché 10 min ─────────────────────────────────────
export type Policy = { texto: string; version: string };
const policyCache = new Map<string, { p: Policy; at: number }>();
export function clearPolicyCache() {
  policyCache.clear();
}

export async function getPolicy(cfg: TiendaConfig, opts: { fetch?: Fetch; force?: boolean; ttlMs?: number } = {}): Promise<Policy | null> {
  const hit = policyCache.get(cfg.key);
  if (hit && !opts.force && Date.now() - hit.at < (opts.ttlMs ?? 600_000)) return hit.p;
  try {
    const res = await (opts.fetch ?? fetch)(`${cfg.url}/integracion/live/politica`, {
      headers: { authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(4000), redirect: "error",
    });
    if (!res.ok) return hit?.p ?? null;
    const d = (await res.json()) as Record<string, unknown>;
    // Mismo criterio que la base (A12-01): se normalizan espacios; si no cabe (10–700) no se usa (no se corta).
    const texto = typeof d.texto === "string" ? legalText(d.texto) : null;
    const version = typeof d.version === "string" ? d.version.trim().slice(0, 64) : "";
    if (!texto || !version) {
      if (typeof d.texto === "string") console.warn(`[tienda] política de ${cfg.key} no válida (debe tener 10–700 caracteres)`);
      return hit?.p ?? null;
    }
    const p = { texto, version };
    policyCache.set(cfg.key, { p, at: Date.now() });
    return p;
  } catch {
    return hit?.p ?? null; // si la tienda no responde se usa la última conocida
  }
}

// Zonas sin envío de la tienda (N1, RESPUESTA-3 §2/§5): códigos DIVIPOLA de 2 (departamento) o 5 (municipio).
// Se consulta cada 10 min como la política; si la tienda no responde se usa la última conocida.
export type StoreZones = { version: string; excluded: string[] };
const zonesCache = new Map<string, { z: StoreZones; at: number }>();
/** A19-05: si la tienda falló hace menos de 60 s no se le vuelve a esperar (el editor y el formulario no tardan 4 s cada vez). */
export const ZONES_FAIL_TTL_MS = 60_000;
const zonesFail = new Map<string, number>();
export function clearZonesCache() {
  zonesCache.clear();
  zonesFail.clear();
}
const CODE_TO_KEY = new Map<string, string>(Object.entries(DANE).map(([k, c]) => [c as string, k]));
const DEP_BY_CODE = new Map<string, string>();
for (const [k, c] of Object.entries(DANE)) DEP_BY_CODE.set((c as string).slice(0, 2), k.split("|")[0]);

/** Códigos DIVIPOLA → claves de cobertura de Live («Departamento» o «Departamento|Municipio»). Ignora desconocidos. */
export function zonesToCoverage(codes: string[]): string[] {
  const out: string[] = [];
  for (const c of codes) {
    if (/^\d{2}$/.test(c) && DEP_BY_CODE.has(c)) out.push(DEP_BY_CODE.get(c)!);
    else if (/^\d{5}$/.test(c) && CODE_TO_KEY.has(c)) out.push(CODE_TO_KEY.get(c)!);
  }
  return out;
}

/** A16-02: si la tienda no responde, las últimas zonas conocidas valen como máximo 7 días; después, ninguna. */
export const ZONES_STALE_MAX_MS = 7 * 86_400_000;
export async function getZones(cfg: TiendaConfig, opts: { fetch?: Fetch; force?: boolean; ttlMs?: number; now?: number } = {}): Promise<StoreZones | null> {
  const now = opts.now ?? Date.now();
  const cached = zonesCache.get(cfg.key);
  if (cached && !opts.force && now - cached.at < (opts.ttlMs ?? 600_000)) return cached.z;
  const hit = cached && now - cached.at <= ZONES_STALE_MAX_MS ? cached : undefined;
  const failedAt = zonesFail.get(cfg.key);
  if (!opts.force && failedAt !== undefined && now - failedAt < ZONES_FAIL_TTL_MS) return hit?.z ?? null;
  const fail = () => (zonesFail.set(cfg.key, now), hit?.z ?? null);
  try {
    const res = await (opts.fetch ?? fetch)(`${cfg.url}/integracion/live/zonas`, {
      headers: { authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(4000), redirect: "error",
    });
    if (!res.ok) return fail();
    const d = (await res.json()) as Record<string, unknown>;
    const list = Array.isArray(d.excluidos) ? d.excluidos.filter((x): x is string => typeof x === "string" && /^\d{2}(\d{3})?$/.test(x)).slice(0, 2000) : null;
    const version = typeof d.version === "string" ? d.version.trim().slice(0, 64) : "";
    if (!list || !version) return fail();
    const z = { version, excluded: zonesToCoverage(list) };
    zonesCache.set(cfg.key, { z, at: now });
    zonesFail.delete(cfg.key);
    return z;
  } catch {
    return fail();
  }
}

/** Catálogo de la tienda para el live (N2 ampliado). null si no responde. Sin caché: lo pide el editor. */
export async function getCatalog(cfg: TiendaConfig, opts: { fetch?: Fetch; upsell?: boolean } = {}): Promise<CatalogProduct[] | null> {
  try {
    const res = await (opts.fetch ?? fetch)(`${cfg.url}/integracion/live/productos${opts.upsell ? "?upsell=1" : ""}`, {
      headers: { authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(6000), redirect: "error",
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (text.length > 2_000_000) return null;
    return parseCatalog(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Huella del cuerpo (diagnóstico; la tienda compara con su propio hash). */
export const bodyHash = (b: unknown) => createHash("sha256").update(JSON.stringify(b)).digest("hex");

// ── Supresión Live → tienda (T3, RESPUESTA-5 §4) ─────────────────────────────────────────────
// POST <TIENDA_URL>/integracion/live/supresion con el esquema de la supresión tienda→Live: X-Fecha (ISO-8601) y
// X-Firma = HMAC-SHA256 hex de «<X-Fecha>.<cuerpo exacto>» con TIENDA_HMAC_<CLAVE>; también el token de la marca.
// 202 = recibida (la tienda la ejecuta a mano dentro del plazo legal). 409 = firma repetida → otra fecha y firma.
export type SuppressionBody = { pedidoLive: string } | { whatsapp: string };
export type SuppressionResult =
  | { kind: "ok"; solicitud: string | null; plazo: string | null } | { kind: "repetida" } | { kind: "auth" }
  | { kind: "definitivo"; status: number; error: string } | { kind: "temporal"; why: string };

/** Secreto HMAC de la marca (mínimo 16 caracteres, como al recibir) o null. */
export function tiendaHmac(storeKey: string | null | undefined, env: Record<string, string | undefined> = process.env): string | null {
  if (!storeKey || !/^[a-z0-9_]{2,30}$/.test(storeKey)) return null;
  const s = env[`TIENDA_HMAC_${storeKey.toUpperCase()}`];
  return s && s.length >= 16 ? s : null;
}

export async function postSuppression(cfg: TiendaConfig, hmac: string, body: SuppressionBody, f: Fetch = fetch, timeoutMs = 8000): Promise<SuppressionResult> {
  const raw = JSON.stringify(body);
  const fecha = new Date().toISOString();
  try {
    const r = await f(`${cfg.url}/integracion/live/supresion`, {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json", "x-fecha": fecha, "x-firma": signBody(hmac, fecha, raw) },
      body: raw, signal: AbortSignal.timeout(timeoutMs), redirect: "error",
    });
    const d = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    // A17-02: solo un 202 con la forma del contrato (R5 §4) cuenta como recibida y permite borrar el dato del titular.
    if (r.status === 202) {
      const solicitud = typeof d.solicitud === "string" || typeof d.solicitud === "number" ? String(d.solicitud).trim().slice(0, 80) : "";
      const plazo = typeof d.plazo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.plazo) && !Number.isNaN(Date.parse(d.plazo)) ? d.plazo : null;
      if (d.ok === true && d.estado === "pendiente" && solicitud && plazo) return { kind: "ok", solicitud, plazo };
    }
    if (r.status >= 200 && r.status < 300) return { kind: "temporal", why: `respuesta ${r.status} sin la forma acordada: no se da por recibida` };
    if (r.status === 409) return { kind: "repetida" };
    if (r.status === 401) return { kind: "auth" };
    if (r.status === 413 || r.status === 422) return { kind: "definitivo", status: r.status, error: typeof d.error === "string" ? d.error.slice(0, 60) : "datos" };
    return { kind: "temporal", why: `HTTP ${r.status}` };
  } catch (e) {
    return { kind: "temporal", why: (e as Error).name === "TimeoutError" ? "la tienda no respondió a tiempo" : "sin conexión con la tienda" };
  }
}
