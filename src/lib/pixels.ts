"use client";
// Píxeles de Meta, TikTok y Google en el navegador. Solo se cargan si la campaña tiene IDs.
// Cada conversión lleva eventId: la API de conversiones del servidor usa el mismo y las plataformas
// la cuentan una sola vez (deduplicación). Los usuarios simulados del live NUNCA generan eventos (D-41).
import type { Pixels } from "./experience";

type Ev = "ViewContent" | "InitiateCheckout" | "Lead" | "Contact" | "Purchase";
type Data = { value?: number; contentName?: string; eventId?: string; orderCode?: string };
type W = Window & {
  fbq?: ((...a: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean; callMethod?: (...a: unknown[]) => void; push?: unknown };
  _fbq?: unknown;
  ttq?: { track: (e: string, p?: object, o?: object) => void; page: () => void; load: (id: string) => void } & Record<string, unknown>;
  dataLayer?: unknown[];
  gtag?: (...a: unknown[]) => void;
};

let cfg: Pixels | null = null;

function script(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

export function initPixels(p: Pixels) {
  if (typeof window === "undefined" || cfg) return;
  cfg = p;
  const w = window as W;
  if (p.meta) {
    const q: unknown[] = [];
    const fbq = ((...a: unknown[]) => void q.push(a)) as NonNullable<W["fbq"]>;
    fbq.queue = q;
    fbq.loaded = true;
    w.fbq = w._fbq = fbq;
    script("https://connect.facebook.net/en_US/fbevents.js");
    fbq("init", p.meta);
    fbq("track", "PageView");
  }
  if (p.tiktok) {
    // Cola mínima compatible con el cargador oficial de TikTok.
    const methods = ["page", "track", "identify", "load"];
    const ttq = { _q: [] as unknown[] } as unknown as NonNullable<W["ttq"]> & { _q: unknown[] };
    for (const m of methods) (ttq as Record<string, unknown>)[m] = (...a: unknown[]) => ttq._q.push([m, ...a]);
    w.ttq = ttq;
    script(`https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(p.tiktok)}&lib=ttq`);
    ttq.page();
  }
  const gid = p.ga4 || p.adsConversion.split("/")[0];
  if (gid) {
    w.dataLayer = w.dataLayer || [];
    w.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments);
    };
    script(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gid)}`);
    w.gtag("js", new Date());
    if (p.ga4) w.gtag("config", p.ga4);
    if (p.adsConversion) w.gtag("config", p.adsConversion.split("/")[0]);
  }
}

const TT: Record<Ev, string> = { ViewContent: "ViewContent", InitiateCheckout: "InitiateCheckout", Lead: "SubmitForm", Contact: "Contact", Purchase: "PlaceAnOrder" };
const GA: Record<Ev, string> = { ViewContent: "view_item", InitiateCheckout: "begin_checkout", Lead: "generate_lead", Contact: "contact", Purchase: "purchase" };

export function pixel(ev: Ev, d: Data) {
  if (typeof window === "undefined" || !cfg) return;
  const w = window as W;
  const money = d.value !== undefined ? { value: d.value, currency: "COP" } : {};
  try {
    if (cfg.meta && w.fbq) w.fbq("track", ev, { ...money, content_name: d.contentName }, d.eventId ? { eventID: d.eventId } : undefined);
    if (cfg.tiktok && w.ttq) w.ttq.track(TT[ev], { ...money, content_name: d.contentName }, d.eventId ? { event_id: d.eventId } : undefined);
    if (w.gtag) {
      if (cfg.ga4) w.gtag("event", GA[ev], { ...money, transaction_id: ev === "Purchase" ? d.orderCode : undefined });
      if (cfg.adsConversion && ev === "Purchase")
        w.gtag("event", "conversion", { send_to: cfg.adsConversion, ...money, transaction_id: d.orderCode });
    }
  } catch {
    // Un píxel bloqueado (adblock) nunca debe romper la compra.
  }
}

/** Solo para pruebas. */
export function _resetPixels() {
  cfg = null;
}
