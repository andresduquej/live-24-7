// Implementación en memoria: desarrollo local sin Supabase y pruebas.
import { randomUUID } from "node:crypto";
import { getCampaign } from "../lib/campaigns.ts";
import { normalizeExperience } from "../lib/experience.ts";
import { emptyOptions, normalizeOptions } from "../lib/pricing.ts";
import type { CampaignDraft, CampaignSummary } from "../lib/campaignDraft.ts";
import { SlugTakenError } from "./types.ts";
import type { CampaignMetrics, NewEvent, NewOrder, OrderPage, OrderStatus, Store, StoredCampaign, StoredLead, StoredOrder } from "./types.ts";

function seed(): CampaignDraft[] {
  const c = getCampaign("demo-bebes");
  if (!c) return [];
  return [
    {
      id: "mem-demo-bebes",
      brand: { id: "mem-brand-1", name: c.brand, whatsapp: c.whatsapp },
      product: { id: "mem-product-1", name: c.product.name, description: c.product.description, priceCop: c.product.priceCop, active: true, options: emptyOptions() },
      slug: c.slug,
      internalName: "Demo",
      muxPlaybackId: c.video.playbackId ?? "",
      videoSrc: c.video.playbackId ? "" : c.video.src,
      youtubeId: "",
      posterUrl: c.video.poster ?? "",
      startSeconds: c.video.startTime ?? 0,
      showForm: c.options.form,
      showWhatsapp: c.options.whatsapp,
      status: "published",
      comments: c.comments,
      experience: c.experience,
    },
  ];
}

/** Igual que campaign_metrics: solo sesiones con 'play' y tope de tiempo real transcurrido + 60 s. */
function watchedMinutes(evs: (NewEvent & { at: number })[]): number {
  const bySession = new Map<string, (NewEvent & { at: number })[]>();
  for (const e of evs) bySession.set(e.sessionId, [...(bySession.get(e.sessionId) ?? []), e]);
  let seconds = 0;
  for (const list of bySession.values()) {
    if (!list.some((e) => e.type === "play")) continue;
    const watched = list.filter((e) => e.type === "watch").reduce((a, e) => a + (e.atSecond ?? 0), 0);
    const span = (Math.max(...list.map((e) => e.at)) - Math.min(...list.map((e) => e.at))) / 1000 + 60;
    seconds += Math.min(watched, span);
  }
  return Math.round((seconds / 60) * 10) / 10;
}

export function createMemoryStore(): Store & { events: NewEvent[] } {
  const orders: StoredOrder[] = [];
  const attempts = new Map<string, number[]>();
  const events: (NewEvent & { at: number })[] = [];
  const drafts: CampaignDraft[] = seed();

  const loginAttempts = new Map<string, { id: string; t: number }[]>();
  let loginSeq = 0;
  const revokedHashes = new Map<string, number>();
  const leads: StoredLead[] = [];
  return {
    kind: "memory",
    events,
    async getPublishedCampaign(slug) {
      const d = drafts.find((x) => x.slug === slug && x.status === "published" && x.product.active);
      if (!d) return null;
      return {
        id: d.id!,
        brandId: d.brand.id!,
        slug: d.slug,
        brand: d.brand.name,
        video: {
          src: d.muxPlaybackId ? `https://stream.mux.com/${d.muxPlaybackId}.m3u8` : d.videoSrc,
          playbackId: d.muxPlaybackId || undefined,
          youtubeId: d.youtubeId || undefined,
          poster: d.posterUrl || undefined,
          startTime: d.startSeconds,
        },
        product: { name: d.product.name, priceCop: d.product.priceCop, description: d.product.description, options: normalizeOptions(d.product.options, d.product.priceCop) },
        comments: [...d.comments].sort((a, b) => a.t - b.t),
        whatsapp: d.brand.whatsapp,
        options: { form: d.showForm, whatsapp: d.showWhatsapp },
        experience: normalizeExperience(d.experience),
      } satisfies StoredCampaign;
    },
    async createOrder(order: NewOrder) {
      const existing = orders.find((o) => o.requestId === order.requestId);
      if (existing) return { order: existing, created: false };
      const quantity = order.quantity ?? 1, discountCop = order.discountCop ?? 0, extrasCop = order.extrasCop ?? 0;
      const stored: StoredOrder = {
        upsellName: null, upsellCop: 0,
        ...order, quantity, items: order.items ?? [], discountCop, extrasCop,
        totalCop: order.totalCop ?? order.priceCop * quantity - discountCop + extrasCop,
        id: randomUUID(), status: "capturado", createdAt: new Date().toISOString(),
      };
      orders.push(stored);
      return { order: stored, created: true };
    },
    async allowSubmit(ipHash, max, windowMs) {
      const now = Date.now();
      const recent = (attempts.get(ipHash) ?? []).filter((t) => now - t < windowMs);
      const ok = recent.length < max;
      if (ok) recent.push(now);
      attempts.set(ipHash, recent);
      return ok;
    },
    async reserveLoginAttempt(key, max, windowMs) {
      const now = Date.now();
      const list = (loginAttempts.get(key) ?? []).filter((a) => now - a.t < windowMs);
      loginAttempts.set(key, list);
      if (list.length >= max) return null;
      const id = String(++loginSeq);
      list.push({ id, t: now });
      return id;
    },
    async releaseLoginAttempt(id) {
      for (const list of loginAttempts.values()) {
        const i = list.findIndex((a) => a.id === id);
        if (i >= 0) return void list.splice(i, 1);
      }
    },
    async revokeSessionHash(tokenHash, expiresAt) {
      const now = Date.now();
      for (const [h, exp] of revokedHashes) if (exp < now) revokedHashes.delete(h);
      revokedHashes.set(tokenHash, expiresAt.getTime());
    },
    async isSessionHashRevoked(tokenHash) {
      return (revokedHashes.get(tokenHash) ?? 0) >= Date.now();
    },
    async getOrder(id) {
      return orders.find((o) => o.id === id) ?? null;
    },
    async addUpsell(orderId, name, cop, windowSeconds) {
      const o = orders.find((x) => x.id === orderId);
      if (!o || (o.upsellCop ?? 0) > 0 || o.status !== "capturado" || Date.now() - Date.parse(o.createdAt) > windowSeconds * 1000) return null;
      o.upsellName = name;
      o.upsellCop = cop;
      o.totalCop += cop;
      return o.totalCop;
    },
    async claimConversion(orderId) {
      const o = orders.find((x) => x.id === orderId) as (StoredOrder & { _capi?: boolean }) | undefined;
      if (!o || o._capi) return null;
      o._capi = true;
      return o.totalCop;
    },
    async createLead(l) {
      const same = (x: StoredLead) =>
        x.requestId === l.requestId ||
        (x.brandId === l.brandId && ((l.whatsapp && x.whatsapp === l.whatsapp) || (l.email && x.email?.toLowerCase() === l.email.toLowerCase())));
      if (leads.some(same)) return { created: false };
      const d = drafts.find((x) => x.id === l.campaignId);
      leads.unshift({ ...l, id: randomUUID(), createdAt: new Date().toISOString(), brand: d?.brand.name ?? "", campaign: d?.internalName ?? "" });
      return { created: true };
    },
    async listLeads(page, pageSize) {
      return { items: leads.slice((page - 1) * pageSize, page * pageSize), total: leads.length, page, pageSize };
    },
    async recordEvent(e) {
      events.push({ ...e, at: Date.now() });
      if (events.length > 50_000) events.splice(0, events.length - 50_000);
    },
    async listOrders(page, pageSize): Promise<OrderPage> {
      const sorted = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
      return { items: sorted.slice((page - 1) * pageSize, page * pageSize), total: orders.length, page, pageSize };
    },
    async setOrderStatus(id: string, status: OrderStatus) {
      const o = orders.find((x) => x.id === id);
      if (!o) return false;
      o.status = status;
      return true;
    },
    async campaignMetrics(since: Date): Promise<CampaignMetrics[]> {
      const t0 = since.getTime();
      const opened = new Set(events.filter((e) => e.at >= t0 && e.type === "view").map((e) => `${e.campaignId}|${e.sessionId}`));
      const recent = events.filter((e) => e.at >= t0 && opened.has(`${e.campaignId}|${e.sessionId}`));
      const uniq = (id: string, type: string) =>
        new Set(recent.filter((e) => e.campaignId === id && e.type === type).map((e) => e.sessionId)).size;
      return drafts
        .map((d) => ({
          campaignId: d.id!,
          slug: d.slug,
          internalName: d.internalName,
          brand: d.brand.name,
          status: d.status,
          visitas: new Set(recent.filter((e) => e.campaignId === d.id).map((e) => e.sessionId)).size,
          reproducciones: uniq(d.id!, "play"),
          minutos: watchedMinutes(recent.filter((e) => e.campaignId === d.id)),
          finalizaron: uniq(d.id!, "ended"),
          clicTienda: uniq(d.id!, "store_click"),
          formularios: uniq(d.id!, "form_submit"),
          clicWhatsapp: uniq(d.id!, "wa_click"),
          pedidos: orders.filter((o) => o.campaignId === d.id && Date.parse(o.createdAt) >= t0).length,
        }))
        .sort((a, b) => b.visitas - a.visitas);
    },

    async listCampaigns(): Promise<CampaignSummary[]> {
      return drafts.map((d) => ({
        id: d.id!,
        slug: d.slug,
        internalName: d.internalName,
        brand: d.brand.name,
        product: d.product.name,
        priceCop: d.product.priceCop,
        status: d.status,
      }));
    },
    async getCampaignDraft(id) {
      const d = drafts.find((x) => x.id === id);
      return d ? structuredClone(d) : null;
    },
    async saveCampaign(draft) {
      if (drafts.some((x) => x.slug === draft.slug && x.id !== draft.id)) throw new SlugTakenError("enlace en uso");
      const copy = structuredClone(draft);
      copy.brand.id ??= randomUUID();
      copy.product.id ??= randomUUID();
      if (copy.id) {
        const i = drafts.findIndex((x) => x.id === copy.id);
        if (i < 0) throw new Error("campaña inexistente");
        drafts[i] = copy;
      } else {
        copy.id = randomUUID();
        drafts.unshift(copy);
      }
      return copy.id;
    },
  };
}
