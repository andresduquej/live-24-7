// Implementación en memoria: desarrollo local sin Supabase y pruebas.
import { randomUUID } from "node:crypto";
import { getCampaign } from "../lib/campaigns.ts";
import type { CampaignDraft, CampaignSummary } from "../lib/campaignDraft.ts";
import { SlugTakenError } from "./types.ts";
import type { NewEvent, NewOrder, OrderPage, OrderStatus, Store, StoredCampaign, StoredOrder } from "./types.ts";

function seed(): CampaignDraft[] {
  const c = getCampaign("demo-bebes");
  if (!c) return [];
  return [
    {
      id: "mem-demo-bebes",
      brand: { id: "mem-brand-1", name: c.brand, whatsapp: c.whatsapp },
      product: { id: "mem-product-1", name: c.product.name, description: c.product.description, priceCop: c.product.priceCop, active: true },
      slug: c.slug,
      internalName: "Demo",
      muxPlaybackId: c.video.playbackId ?? "",
      videoSrc: c.video.playbackId ? "" : c.video.src,
      posterUrl: c.video.poster ?? "",
      startSeconds: c.video.startTime ?? 0,
      showForm: c.options.form,
      showWhatsapp: c.options.whatsapp,
      status: "published",
      comments: c.comments,
    },
  ];
}

export function createMemoryStore(): Store & { events: NewEvent[] } {
  const orders: StoredOrder[] = [];
  const attempts = new Map<string, number[]>();
  const events: NewEvent[] = [];
  const drafts: CampaignDraft[] = seed();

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
          poster: d.posterUrl || undefined,
          startTime: d.startSeconds,
        },
        product: { name: d.product.name, priceCop: d.product.priceCop, description: d.product.description },
        comments: [...d.comments].sort((a, b) => a.t - b.t),
        whatsapp: d.brand.whatsapp,
        options: { form: d.showForm, whatsapp: d.showWhatsapp },
      } satisfies StoredCampaign;
    },
    async createOrder(order: NewOrder) {
      const existing = orders.find((o) => o.requestId === order.requestId);
      if (existing) return { order: existing, created: false };
      const stored: StoredOrder = { ...order, id: randomUUID(), status: "capturado", createdAt: new Date().toISOString() };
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
    async recordEvent(e) {
      events.push(e);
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
