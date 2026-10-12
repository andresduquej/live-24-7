// API de conversiones del servidor (Meta CAPI, TikTok Events API, GA4 Measurement Protocol).
// Complementa el píxel del navegador (que los bloqueadores y iOS frenan). Mismo event_id que el píxel
// → cada plataforma cuenta la compra una sola vez.
// Tokens: variables de entorno por ID de píxel, cargadas desde ~/.config/live247/*.env (nunca en la base
// ni en el repositorio):  CAPI_META_<pixelId> · CAPI_TIKTOK_<pixelCode> · MP_GA4_<G_XXXX con _ en vez de ->
// Datos personales: correo y teléfono SOLO en SHA-256 (lo que exigen las plataformas). Nunca se registran.
import { createHash } from "node:crypto";
import type { Pixels } from "../lib/experience.ts";

export type Conversion = {
  eventId: string;
  orderCode: string;
  valueCop: number;
  contentName: string;
  quantity: number;
  phone: string; // 3XXXXXXXXX
  email: string;
  city: string;
  url: string;
  ip: string;
  userAgent: string;
  cookies: { fbp?: string; fbc?: string; ttp?: string; ga?: string };
};

type Fetch = typeof fetch;
const sha = (v: string) => createHash("sha256").update(v.trim().toLowerCase()).digest("hex");
const envKey = (prefix: string, id: string) => `${prefix}${id.replace(/[^A-Za-z0-9]/g, "_")}`;
const digits = (p: string) => {
  const d = p.replace(/\D/g, "");
  return d.length === 10 ? `57${d}` : d;
};

export function tokensFor(px: Pixels, env: Record<string, string | undefined> = process.env) {
  return {
    meta: px.meta ? env[envKey("CAPI_META_", px.meta)] : undefined,
    tiktok: px.tiktok ? env[envKey("CAPI_TIKTOK_", px.tiktok)] : undefined,
    ga4: px.ga4 ? env[envKey("MP_GA4_", px.ga4)] : undefined,
  };
}

/** Cuerpos de cada API (separados para poder probarlos sin red). */
export function buildPayloads(px: Pixels, c: Conversion, now = Date.now()) {
  const t = Math.floor(now / 1000);
  const phone = digits(c.phone);
  const meta = {
    data: [
      {
        event_name: "Purchase",
        event_time: t,
        event_id: c.eventId,
        action_source: "website",
        event_source_url: c.url,
        user_data: {
          ph: [sha(phone)],
          ...(c.email ? { em: [sha(c.email)] } : {}),
          ct: [sha(c.city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/gi, ""))],
          country: [sha("co")],
          client_ip_address: c.ip || undefined,
          client_user_agent: c.userAgent || undefined,
          fbp: c.cookies.fbp,
          fbc: c.cookies.fbc,
        },
        custom_data: { currency: "COP", value: c.valueCop, order_id: c.orderCode, content_name: c.contentName, num_items: c.quantity },
      },
    ],
  };
  const tiktok = {
    event_source: "web",
    event_source_id: px.tiktok,
    data: [
      {
        event: "PlaceAnOrder",
        event_time: t,
        event_id: c.eventId,
        user: {
          phone: sha(`+${phone}`),
          ...(c.email ? { email: sha(c.email) } : {}),
          ip: c.ip || undefined,
          user_agent: c.userAgent || undefined,
          ttp: c.cookies.ttp,
        },
        properties: { currency: "COP", value: c.valueCop, order_id: c.orderCode, content_type: "product", contents: [{ content_name: c.contentName, quantity: c.quantity }] },
        page: { url: c.url },
      },
    ],
  };
  // client_id de GA: de la cookie _ga ("GA1.1.123.456" → "123.456"); si no hay, uno estable por pedido.
  const gaCid = c.cookies.ga?.split(".").slice(-2).join(".") || `${parseInt(sha(c.eventId).slice(0, 8), 16)}.${t}`;
  const ga4 = { client_id: gaCid, events: [{ name: "purchase", params: { transaction_id: c.orderCode, value: c.valueCop, currency: "COP", items: [{ item_name: c.contentName, quantity: c.quantity }] } }] };
  return { meta, tiktok, ga4 };
}

/** Envía la compra a las plataformas configuradas. Nunca lanza: una falla no afecta el pedido. */
export async function sendPurchase(px: Pixels, c: Conversion, opts: { fetch?: Fetch; env?: Record<string, string | undefined>; timeoutMs?: number } = {}) {
  const f = opts.fetch ?? fetch;
  const tok = tokensFor(px, opts.env);
  const body = buildPayloads(px, c);
  const signal = () => AbortSignal.timeout(opts.timeoutMs ?? 5000);
  const jobs: Promise<[string, number | string]>[] = [];
  if (px.meta && tok.meta)
    jobs.push(
      f(`https://graph.facebook.com/v21.0/${px.meta}/events`, {
        method: "POST", signal: signal(), headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body.meta, access_token: tok.meta }), // token en el cuerpo, no en la URL (logs)
      }).then((r) => ["meta", r.status] as [string, number], (e) => ["meta", String((e as Error).name)]),
    );
  if (px.tiktok && tok.tiktok)
    jobs.push(
      f("https://business-api.tiktok.com/open_api/v1.3/event/track/", {
        method: "POST", signal: signal(), headers: { "content-type": "application/json", "Access-Token": tok.tiktok },
        body: JSON.stringify(body.tiktok),
      }).then((r) => ["tiktok", r.status] as [string, number], (e) => ["tiktok", String((e as Error).name)]),
    );
  if (px.ga4 && tok.ga4)
    jobs.push(
      f(`https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(px.ga4)}&api_secret=${encodeURIComponent(tok.ga4)}`, {
        method: "POST", signal: signal(), body: JSON.stringify(body.ga4),
      }).then((r) => ["ga4", r.status] as [string, number], (e) => ["ga4", String((e as Error).name)]),
    );
  const results = await Promise.all(jobs);
  for (const [p, s] of results) if (s !== 200 && s !== 204) console.warn(`[conversiones] ${p}: ${s}`); // sin datos personales
  return results;
}

/** Cookies de los píxeles en la petición (para atribución). */
export function pixelCookies(cookieHeader: string | null) {
  const get = (n: string) => cookieHeader?.match(new RegExp(`(?:^|;\\s*)${n}=([^;]{1,200})`))?.[1];
  return { fbp: get("_fbp"), fbc: get("_fbc"), ttp: get("_ttp"), ga: get("_ga") };
}

/** Envía la compra UNA sola vez por pedido con el total final (upsell incluido). Nunca lanza. */
export async function dispatchPurchase(
  store: { claimConversion(id: string): Promise<number | null>; getOrder(id: string): Promise<import("./types.ts").StoredOrder | null> },
  orderId: string,
  px: Pixels,
  ctx: { url: string; ip: string; userAgent: string; cookies: Conversion["cookies"] },
) {
  try {
    if (!px.meta && !px.tiktok && !px.ga4) return;
    const total = await store.claimConversion(orderId);
    if (total === null) return; // ya se envió
    const o = await store.getOrder(orderId);
    if (!o || o.suppressedAt || ["cancelado", "rechazado"].includes(o.status)) return; // A13-03
    await sendPurchase(px, {
      eventId: o.requestId, orderCode: o.code, valueCop: total,
      contentName: o.upsellName ? `${o.producto} + ${o.upsellName}` : o.producto,
      quantity: o.quantity + (o.upsellCop ? 1 : 0),
      phone: o.telefono, email: o.correo, city: o.municipio, ...ctx,
    });
  } catch (err) {
    console.warn("[conversiones] envío falló:", (err as Error).message);
  }
}

/** Ventana del upsell (segundos): la cuenta regresiva + 1 minuto de gracia, máximo 15 min; sin cuenta, 10 min. */
export const upsellWindow = (timerMinutes: number) => Math.min(900, timerMinutes > 0 ? timerMinutes * 60 + 60 : 600);
