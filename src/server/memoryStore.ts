// Implementación en memoria: desarrollo local sin Supabase y pruebas.
import { randomUUID } from "node:crypto";
import { getCampaign } from "../lib/campaigns.ts";
import type { NewEvent, NewOrder, OrderPage, OrderStatus, Store, StoredCampaign, StoredOrder } from "./types.ts";

export function createMemoryStore(): Store & { events: NewEvent[] } {
  const orders: StoredOrder[] = [];
  const attempts = new Map<string, number[]>();
  const events: NewEvent[] = [];

  return {
    kind: "memory",
    events,
    async getPublishedCampaign(slug) {
      const c = getCampaign(slug);
      return c ? ({ ...c, id: `mem-${c.slug}`, brandId: `mem-brand-${c.slug}` } satisfies StoredCampaign) : null;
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
      const sorted = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { items: sorted.slice((page - 1) * pageSize, page * pageSize), total: orders.length, page, pageSize };
    },
    async setOrderStatus(id: string, status: OrderStatus) {
      const o = orders.find((x) => x.id === id);
      if (!o) return false;
      o.status = status;
      return true;
    },
  };
}
