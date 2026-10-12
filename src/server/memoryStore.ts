// Implementación en memoria: desarrollo local sin Supabase y pruebas.
import { randomUUID } from "node:crypto";
import { getCampaign } from "../lib/campaigns.ts";
import { normalizeExperience } from "../lib/experience.ts";
import { emptyOptions, normalizeOptions } from "../lib/pricing.ts";
import type { CampaignDraft, CampaignSummary } from "../lib/campaignDraft.ts";
import { InvalidDataError, SlugTakenError } from "./types.ts";
import type { BrandDomain, CampaignMetrics, NewEvent, NewOrder, OrderPage, OrderStatus, Store, StoredCampaign, StoredLead, StoredOrder, SuppressionRow } from "./types.ts";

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

export function createMemoryStore(): Store & { events: NewEvent[]; setBrandStoreKey(brandId: string, key: string | null): void } {
  const orders: StoredOrder[] = [];
  const attempts = new Map<string, number[]>();
  const events: (NewEvent & { at: number })[] = [];
  const domains = new Map<string, BrandDomain>();
  const drafts: CampaignDraft[] = seed();

  const loginAttempts = new Map<string, { id: string; t: number }[]>();
  let loginSeq = 0;
  const revokedHashes = new Map<string, number>();
  const leads: StoredLead[] = [];
  type Out = { orderId: string; brandId: string; body: Record<string, unknown> | null; attempts: number; createdAt: string; nextAt: number; lockedUntil?: number; done?: boolean; owner?: string; retryFrom?: string };
  const outbox = new Map<string, Out>();
  const brandKeys = new Map<string, string>();
  const suppressions: (SuppressionRow & { nextAt: number; lockedUntil: number; lockedBy: string | null; retryFrom: string | null })[] = [];
  /** A17-05/A18-04: un reenvío por titular mientras su dato sigue guardado (pendiente o fallido; el fallido se reabre). */
  function enqueueSuppression(brandId: string, brand: string, kind: "pedido" | "whatsapp", subject: string, n: number): string {
    const prev = suppressions.find((s) => s.brandId === brandId && s.kind === kind && s.subject === subject && (s.state === "pendiente" || s.state === "fallido"));
    if (prev) {
      prev.localRecords += n;
      if (prev.state === "fallido") Object.assign(prev, { state: "pendiente", nextAt: Date.now(), retryFrom: new Date().toISOString(), lastError: null, lockedUntil: 0, lockedBy: null });
      return prev.id;
    }
    const id = randomUUID();
    suppressions.unshift({
      id, brandId, brand, kind, subject, localRecords: n, state: "pendiente", attempts: 0, lastError: null, storeRequest: null, storeDeadline: null,
      createdAt: new Date().toISOString(), sentAt: null, nextAt: Date.now(), lockedUntil: 0, lockedBy: null, retryFrom: null,
    });
    return id;
  }
  const nonces = new Set<string>();
  type ChatM = import("./types.ts").NewChatMessage & { id: string; createdAt: string; leadId: string | null };
  const chat: ChatM[] = [];
  type Fup = { id: string; brandId: string; campaignId: string | null; whatsapp: string; refCode: string; intent: import("./types.ts").ChatIntent | null; createdAt: string;
    state: string | null; nextAt: number; lock?: number; at?: string; error?: string | null; visit?: string; consent: string; consentAt?: string; attempts?: number; owner?: string };
  const fups: Fup[] = [];
  return {
    kind: "memory",
    events,
    async getPublishedCampaign(slug) {
      const d = drafts.find((x) => x.slug === slug && x.status === "published" && x.product.active);
      if (!d) return null;
      return {
        id: d.id!,
        brandId: d.brand.id!,
        storeKey: brandKeys.get(d.brand.id!) ?? null,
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
      // A20-03: como la base (orders_code_canonico): solo el código que Live emite.
      if (!/^LV-[0-9A-F]{8}$/.test(order.code)) throw new InvalidDataError("código de pedido no válido");
      const existing = orders.find((o) => o.requestId === order.requestId);
      if (existing) return { order: existing, created: false };
      const quantity = order.quantity ?? 1, discountCop = order.discountCop ?? 0, extrasCop = order.extrasCop ?? 0;
      const stored: StoredOrder = {
        upsellName: null, upsellCop: 0,
        ...order, quantity, items: order.items ?? [], discountCop, extrasCop,
        totalCop: order.totalCop ?? order.priceCop * quantity - discountCop + extrasCop,
        id: randomUUID(), status: "capturado", createdAt: new Date().toISOString(),
      };
      if (stored.storeState === "pendiente_envio")
        outbox.set(stored.id, { orderId: stored.id, brandId: stored.brandId, body: null, attempts: 0, createdAt: stored.createdAt, nextAt: order.storeSendAfter ? Date.parse(order.storeSendAfter) : Date.now() });
      if (order.upsellUntil) (stored as StoredOrder & { _until?: number })._until = Date.parse(order.upsellUntil);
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
    async findOrderByRequest(requestId) {
      return orders.find((o) => o.requestId === requestId) ?? null;
    },
    async addUpsell(orderId, name, cop, windowSeconds) {
      const o = orders.find((x) => x.id === orderId);
      const ob = outbox.get(orderId);
      const oo = o as (StoredOrder & { _capi?: boolean; _decided?: boolean; _until?: number }) | undefined;
      if (!oo || (oo.upsellCop ?? 0) > 0 || oo.status !== "capturado" || oo._decided || oo._capi) return null;
      if (Date.now() > (oo._until ?? Date.parse(oo.createdAt) + windowSeconds * 1000)) return null;
      if (oo.suppressedAt || (ob && (ob.body || ob.done || (ob.lockedUntil ?? 0) > Date.now()))) return null; // ya salió hacia la tienda (A10-03)
      oo._decided = true;
      oo.upsellName = name;
      oo.upsellCop = cop;
      oo.totalCop += cop;
      return oo.totalCop;
    },
    async declineUpsell(orderId) {
      const o = orders.find((x) => x.id === orderId) as (StoredOrder & { _decided?: boolean }) | undefined;
      if (o) o._decided = true;
    },
    async pendingConversions(olderThanSeconds, limit) {
      const until = Date.now() - olderThanSeconds * 1000;
      return orders
        .filter((o) => !(o as StoredOrder & { _capi?: boolean })._capi && !o.suppressedAt && !["cancelado", "rechazado"].includes(o.status) && Date.parse(o.createdAt) < until && Date.parse(o.createdAt) > Date.now() - 86_400_000)
        .slice(0, limit)
        .map((o) => ({ id: o.id, campaignId: o.campaignId }));
    },
    async claimConversion(orderId) {
      const o = orders.find((x) => x.id === orderId) as (StoredOrder & { _capi?: boolean }) | undefined;
      if (!o || o._capi) return null;
      o._capi = true;
      return o.totalCop;
    },
    // Integración con la tienda: misma semántica que la base (pruebas y modo sin base).
    async releaseOutbox(orderId) {
      const o = outbox.get(orderId);
      if (o && !o.body && !o.done) o.nextAt = Date.now();
    },
    async claimOutbox(limit, leaseSeconds, owner) {
      const now = Date.now();
      const due = [...outbox.values()].filter((o) => !o.done && o.nextAt <= now && (o.lockedUntil ?? 0) < now).sort((a, b) => a.nextAt - b.nextAt).slice(0, limit);
      for (const o of due) Object.assign(o, { lockedUntil: now + leaseSeconds * 1000, owner });
      return due.map((o) => ({ orderId: o.orderId, brandId: o.brandId, body: o.body, attempts: o.attempts, createdAt: o.createdAt, retryFrom: o.retryFrom ?? null }));
    },
    async integrationContext(orderId) {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return null;
      const d = drafts.find((x) => x.id === order.campaignId) ?? drafts.find((x) => x.slug && orders.some((o) => o.campaignId === order.campaignId));
      return {
        order, storeKey: brandKeys.get(order.brandId) ?? null, slug: d?.slug ?? "",
        options: normalizeOptions(d?.product.options, d?.product.priceCop ?? order.priceCop),
        upsellSku: normalizeExperience(d?.experience).form.upsell.sku,
      };
    },
    async freezeOutboxBody(orderId, body, owner) {
      const o = outbox.get(orderId);
      // A18-01/A19-01: cerrado por una supresión, de otro ciclo o con el arriendo vencido → no se guarda.
      if (!o || o.done || o.owner !== owner || (o.lockedUntil ?? 0) <= Date.now()) return null;
      if (!o.body) o.body = body;
      return o.body;
    },
    async outboxStillMine(orderId, owner, leaseSeconds = 300) {
      const o = outbox.get(orderId);
      if (!o || o.done || o.owner !== owner || (o.lockedUntil ?? 0) <= Date.now()) return false;
      o.lockedUntil = Date.now() + Math.max(leaseSeconds, 30) * 1000; // A19-01: se renueva para la duración del envío
      return true;
    },
    async finishOutbox(orderId, r, owner) {
      const o = outbox.get(orderId);
      if (!o || (owner && o.owner !== owner)) return;
      o.attempts = r.attempts;
      o.lockedUntil = undefined;
      o.owner = undefined;
      if (r.clearBody) o.body = null;
      if (r.done) o.done = true;
      else o.nextAt = (r.nextAt ?? new Date()).getTime();
    },
    async retryOutbox(orderId) {
      const ord = orders.find((x) => x.id === orderId);
      if (!ord || ord.suppressedAt || !["sin_enviar", "por_revisar", "config", "pendiente_envio"].includes(ord.storeState ?? "")) return false;
      const cur = outbox.get(orderId);
      if (cur && (cur.lockedUntil ?? 0) > Date.now()) return false; // A20-05: envío en curso (arriendo vigente) → no se toca
      const now = new Date().toISOString();
      const o = cur ?? { orderId, brandId: ord.brandId, body: null, attempts: 0, createdAt: now, nextAt: 0 };
      outbox.set(orderId, Object.assign(o, { done: false, nextAt: Date.now(), attempts: 0, retryFrom: now, lockedUntil: undefined, owner: undefined }));
      await this.updateStoreFields(orderId, { storeState: "pendiente_envio", storeError: null });
      return true;
    },
    async updateStoreFields(orderId, f) {
      const o = orders.find((x) => x.id === orderId);
      if (!o) return;
      // A19-02: como la base (trigger orders_keep_suppressed): un pedido suprimido no recupera guía ni rastreo.
      const blocked = o.suppressedAt ? ["storeGuide", "storeTrackingUrl"] : [];
      for (const [k, v] of Object.entries(f)) if (v !== undefined && !blocked.includes(k)) (o as Record<string, unknown>)[k] = v;
    },
    async ordersToPoll(limit) {
      const since = Date.now() - 30 * 86400_000, before = Date.now() - 10 * 60_000;
      return orders
        .filter((o) => o.storeState === "enviado" && !o.suppressedAt && Date.parse(o.createdAt) > since && !["entregado", "rechazado", "cancelado"].includes(o.storeStatus ?? "")
          && (!o.storeCheckedAt || Date.parse(o.storeCheckedAt) < before))
        .slice(0, limit)
        .map((o) => ({ id: o.id, requestId: o.requestId, brandId: o.brandId, storeKey: brandKeys.get(o.brandId) ?? null }));
    },
    async brandLiveSummary(brandId, since, until) {
      const t0 = since.getTime(), t1 = until.getTime();
      return drafts
        .filter((d) => d.brand.id === brandId)
        .map((d) => {
          const os = orders.filter((o) => o.campaignId === d.id && !["cancelado", "rechazado"].includes(o.status) && Date.parse(o.createdAt) >= t0 && Date.parse(o.createdAt) < t1);
          const up = os.filter((o) => (o.upsellCop ?? 0) > 0).length;
          return {
            slug: d.slug, nombre: d.internalName, estado: d.status ?? "draft",
            visitas: new Set(events.filter((e) => e.campaignId === d.id && e.type === "view" && e.at >= t0 && e.at < t1).map((e) => e.sessionId)).size,
            pedidos: os.length, ventasCop: os.reduce((n, o) => n + o.totalCop, 0), upsellPct: os.length ? Math.round((1000 * up) / os.length) / 10 : 0,
            creado: new Date(0).toISOString(),
          };
        });
    },
    async brandLiveSummaryV2(brandId, since, until) {
      const t0 = since.getTime(), t1 = until.getTime();
      return drafts
        .filter((d) => d.brand.id === brandId)
        .map((d) => {
          const os = orders.filter((o) => o.campaignId === d.id && Date.parse(o.createdAt) >= t0 && Date.parse(o.createdAt) < t1);
          return {
            campanaId: d.id!, slug: d.slug, nombre: d.internalName, estado: d.status ?? "draft",
            visitas: new Set(events.filter((e) => e.campaignId === d.id && e.type === "view" && e.at >= t0 && e.at < t1).map((e) => e.sessionId)).size,
            porRevisar: os.filter((o) => o.storeState === "por_revisar" || o.storeState === "config").length,
            rechazadosTienda: os.filter((o) => o.storeState === "rechazado_tienda").length,
            sinEnviar: os.filter((o) => o.storeState === "sin_enviar").length,
            actualizado: new Date().toISOString(),
          };
        });
    },
    async brandDomain(brandId) {
      const d = domains.get(brandId);
      return d ? { ...d } : null;
    },
    async setBrandDomain(brandId, domain, token) {
      if (domain && [...domains.entries()].some(([b, d]) => b !== brandId && d.domain === domain && d.verifiedAt)) return false;
      if (domain) domains.set(brandId, { domain, token: token ?? "", setAt: new Date().toISOString(), verifiedAt: null, activeAt: null, failAt: null });
      else domains.delete(brandId);
      return true;
    },
    async patchDomain(brandId, domain, patch) {
      const d = domains.get(brandId);
      if (!d || d.domain !== domain) return false;
      if (patch.verifiedAt && [...domains.entries()].some(([b, o]) => b !== brandId && o.domain === domain && o.verifiedAt)) return false;
      Object.assign(d, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
      return true;
    },
    async activeDomains() {
      return [...domains.entries()].filter(([, d]) => d.activeAt).map(([brandId, d]) => ({ domain: d.domain, brandId }));
    },
    async domainsToCheck(pendingDays) {
      const since = Date.now() - pendingDays * 86_400_000;
      return [...domains.entries()].filter(([, d]) => d.verifiedAt || Date.parse(d.setAt) > since).map(([brandId, d]) => ({ ...d, brandId }));
    },
    async latestPublishedSlug(brandId) {
      return drafts.filter((d) => d.brand.id === brandId && d.status === "published").at(-1)?.slug ?? null;
    },
    async integratedBrands() {
      return [...brandKeys.entries()].map(([id, storeKey]) => ({ id, storeKey }));
    },
    async useNonce(sigHash) {
      if (nonces.has(sigHash)) return false;
      nonces.add(sigHash);
      return true;
    },
    async suppressSigned(sigHash, ttl, brandId, orderCode, phone) {
      if ((orderCode === null) === (phone === null)) throw new InvalidDataError("un titular: pedido o whatsapp"); // A17-01
      // A18-02: el titular con la forma que Live emite, antes de gastar la firma.
      if (orderCode !== null && !/^LV-[0-9A-F]{8}$/.test(orderCode)) throw new InvalidDataError("pedido no válido");
      if (phone !== null && !/^(57)?3\d{9}$/.test(phone.replace(/\D/g, ""))) throw new InvalidDataError("whatsapp no válido");
      if (!(await this.useNonce(sigHash, ttl))) return null;
      try {
        // A20-02: por pedido, Live suprime a todo el titular (mismo celular): los OTROS pedidos se le reenvían a la tienda.
        const open = (o: (typeof orders)[number]) => o.brandId === brandId && !(o as { suppressed?: boolean }).suppressed;
        const holder = orderCode ? orders.find((o) => open(o) && o.code === orderCode)?.telefono.slice(-10) : undefined;
        const more = holder
          ? orders.filter((o) => open(o) && o.code !== orderCode && o.telefono.slice(-10) === holder && /^LV-[0-9A-F]{8}$/.test(o.code)).map((o) => o.code)
          : [];
        const n = await this.suppressSubject(brandId, orderCode, phone);
        if (brandKeys.has(brandId)) {
          const name = drafts.find((d) => d.brand.id === brandId)?.brand.name ?? "";
          for (const c of more) enqueueSuppression(brandId, name, "pedido", c, 0);
        }
        return n;
      } catch (e) {
        nonces.delete(sigHash); // A18-05: como la transacción de la base, si falla la firma no queda gastada
        throw e;
      }
    },
    async suppressSubject(brandId, orderCode, phone) {
      let v = phone ? phone.replace(/\D/g, "").slice(-10) : null;
      if (!v && orderCode) v = orders.find((o) => o.brandId === brandId && o.code === orderCode)?.telefono.slice(-10) ?? null;
      let n = 0;
      const emails = new Set<string>();
      for (const o of orders) {
        if (o.brandId !== brandId || (o as { suppressed?: boolean }).suppressed) continue;
        if ((orderCode && o.code === orderCode) || (v && o.telefono.slice(-10) === v)) {
          if (o.correo) emails.add(o.correo.toLowerCase());
          Object.assign(o, { nombres: "[suprimido]", telefono: "3000000000", direccion: "[suprimido]", complemento: "", correo: "", suppressed: true,
            suppressedAt: new Date().toISOString(), storeGuide: null, storeTrackingUrl: null,
            ...(o.storeState === "pendiente_envio" || o.storeState === "config" ? { storeState: "por_revisar" as const, storeError: "Datos suprimidos antes de enviar" } : {}) });
          const ob = outbox.get(o.id);
          // A19-03: envío en curso (arriendo vigente con el cuerpo congelado): la tienda recibe la supresión después del pedido.
          if (ob && !ob.done && ob.body && ob.owner && (ob.lockedUntil ?? 0) > Date.now() && brandKeys.has(brandId) && /^LV-[0-9A-F]{8}$/.test(o.code)) {
            const sid = enqueueSuppression(brandId, drafts.find((d) => d.brand.id === brandId)?.brand.name ?? "", "pedido", o.code, 0);
            const s = suppressions.find((x) => x.id === sid)!;
            s.nextAt = Math.max(s.nextAt, (ob.lockedUntil ?? 0) + 30_000);
          }
          if (ob) Object.assign(ob, { body: null, done: true, owner: undefined, lockedUntil: undefined }); // A18-01: también se quita el arriendo
          n++;
        }
      }
      if (v) for (let i = leads.length - 1; i >= 0; i--) if (leads[i].brandId === brandId && (leads[i].whatsapp ?? "").replace(/\D/g, "").slice(-10) === v) { leads.splice(i, 1); n++; }
      // A17-03: como la base, también el chat (por teléfono y por el correo de sus pedidos) y los contactos con esos correos.
      for (let i = chat.length - 1; i >= 0; i--) {
        const m = chat[i];
        if (m.brandId === brandId && ((v && (m.phone ?? "").replace(/\D/g, "").slice(-10) === v) || (m.email && emails.has(m.email.toLowerCase())))) { chat.splice(i, 1); n++; }
      }
      if (emails.size) for (let i = leads.length - 1; i >= 0; i--) if (leads[i].brandId === brandId && leads[i].email && emails.has(leads[i].email!.toLowerCase())) { leads.splice(i, 1); n++; }
      return n;
    },
    // Supresión directa y su reenvío (T3): misma semántica que la base (migración 18).
    async suppressDirect(brandId, orderCode, phone) {
      if ((orderCode === null) === (phone === null)) throw new InvalidDataError("un titular: pedido o whatsapp");
      if (orderCode !== null && !/^LV-[0-9A-F]{8}$/.test(orderCode)) throw new InvalidDataError("pedido no válido");
      const v = phone === null ? null : phone.replace(/\D/g, "").slice(-10);
      if (v !== null && !/^3\d{9}$/.test(v)) throw new InvalidDataError("whatsapp no válido");
      const kind = orderCode ? ("pedido" as const) : ("whatsapp" as const);
      const subject = (orderCode ?? v)!;
      // A18-04: suppressSubject suprime también los otros pedidos del mismo titular (mismo celular): se anotan antes para
      // reenviarlos uno por uno (lo que Live suprime es lo que la tienda recibe).
      const open = (o: (typeof orders)[number]) => o.brandId === brandId && !(o as { suppressed?: boolean }).suppressed;
      const holder = orderCode ? orders.find((o) => open(o) && o.code === orderCode)?.telefono.slice(-10) : undefined;
      const more = holder
        ? orders.filter((o) => open(o) && o.code !== orderCode && o.telefono.slice(-10) === holder && /^LV-[0-9A-F]{8}$/.test(o.code)).map((o) => o.code)
        : [];
      const n = await this.suppressSubject(brandId, orderCode, v);
      const brand = drafts.find((d) => d.brand.id === brandId)?.brand.name ?? "";
      if (brandKeys.has(brandId)) {
        const id = enqueueSuppression(brandId, brand, kind, subject, n);
        for (const c of more) enqueueSuppression(brandId, brand, "pedido", c, 0);
        return { id, registros: n, reenvio: true };
      }
      const id = randomUUID();
      suppressions.unshift({
        id, brandId, brand, kind, subject: null, localRecords: n, state: "local",
        attempts: 0, lastError: null, storeRequest: null, storeDeadline: null, createdAt: new Date().toISOString(), sentAt: null,
        nextAt: Date.now(), lockedUntil: 0, lockedBy: null, retryFrom: null,
      });
      return { id, registros: n, reenvio: false };
    },
    async suppressEmail(brandId, email) {
      const e = email.trim().toLowerCase();
      if (e.length > 254 || !/^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,63}$/.test(e)) throw new InvalidDataError("correo no válido");
      const open = orders.filter((o) => o.brandId === brandId && !(o as { suppressed?: boolean }).suppressed);
      const mine = open.filter((o) => (o.correo ?? "").toLowerCase() === e);
      const codes = mine.map((o) => o.code);
      // A19-04: «pedidos» son todos los que se suprimen: los del correo y los del mismo celular (suppressSubject).
      const phones = new Set(mine.map((o) => o.telefono.slice(-10)));
      const pedidos = open.filter((o) => (o.correo ?? "").toLowerCase() === e || phones.has(o.telefono.slice(-10))).length;
      let n = 0;
      for (const c of codes) n += (await this.suppressDirect(brandId, c, null)).registros;
      for (let i = leads.length - 1; i >= 0; i--) if (leads[i].brandId === brandId && (leads[i].email ?? "").toLowerCase() === e) { leads.splice(i, 1); n++; }
      for (let i = chat.length - 1; i >= 0; i--) if (chat[i].brandId === brandId && (chat[i].email ?? "").toLowerCase() === e) { chat.splice(i, 1); n++; }
      const id = randomUUID();
      suppressions.unshift({
        id, brandId, brand: drafts.find((d) => d.brand.id === brandId)?.brand.name ?? "", kind: "correo", subject: null, localRecords: n, state: "local",
        attempts: 0, lastError: null, storeRequest: null, storeDeadline: null, createdAt: new Date().toISOString(), sentAt: null,
        nextAt: 0, lockedUntil: 0, lockedBy: null, retryFrom: null, // A17-04: sin hash del titular
      });
      return { id, registros: n, pedidos };
    },
    async claimSuppressions(limit, leaseSeconds, owner) {
      const now = Date.now();
      return suppressions
        .filter((s) => s.state === "pendiente" && s.nextAt <= now && s.lockedUntil < now)
        .sort((a, b) => a.nextAt - b.nextAt).slice(0, Math.max(1, Math.min(limit, 50)))
        .map((s) => {
          Object.assign(s, { lockedUntil: now + leaseSeconds * 1000, lockedBy: owner });
          return {
            id: s.id, brandId: s.brandId, storeKey: brandKeys.get(s.brandId) ?? null, pedidoLive: s.kind === "pedido" ? s.subject : null,
            whatsapp: s.kind === "whatsapp" ? s.subject : null, attempts: s.attempts, createdAt: s.createdAt, retryFrom: s.retryFrom,
          };
        });
    },
    async finishSuppression(id, owner, f) {
      const s = suppressions.find((x) => x.id === id && x.lockedBy === owner && x.state === "pendiente");
      if (!s) return false;
      Object.assign(s, { state: f.state, attempts: f.attempts, lockedUntil: 0, lockedBy: null, lastError: f.state === "enviado" ? null : (f.error ?? null) });
      if (f.state === "pendiente") s.nextAt = f.nextAt?.getTime() ?? Date.now();
      if (f.state === "enviado") Object.assign(s, { subject: null, storeRequest: f.request ?? null, storeDeadline: f.deadline ?? null, sentAt: new Date().toISOString() });
      return true;
    },
    async retrySuppression(id) {
      const s = suppressions.find((x) => x.id === id && x.state === "fallido");
      if (!s || suppressions.some((x) => x !== s && x.brandId === s.brandId && x.kind === s.kind && x.subject === s.subject && x.state === "pendiente")) return false;
      Object.assign(s, { state: "pendiente", nextAt: Date.now(), retryFrom: new Date().toISOString(), lastError: null, lockedUntil: 0, lockedBy: null });
      return true;
    },
    async listSuppressions(limit) {
      return suppressions.slice(0, Math.max(1, Math.min(200, limit))).map(({ nextAt: _n, lockedUntil: _l, lockedBy: _b, retryFrom: _r, ...row }) => row);
    },
    /** Solo pruebas: marcar una marca como integrada. */
    setBrandStoreKey(brandId: string, key: string | null) {
      if (key) brandKeys.set(brandId, key);
      else brandKeys.delete(brandId);
    },
    // Chat y seguimiento (D-52): misma semántica que la base.
    async createChatMessage(m) {
      const id = randomUUID();
      chat.unshift({ ...m, id, createdAt: new Date().toISOString(), leadId: null });
      if (chat.length > 5000) chat.pop();
      return id;
    },
    async getChatMessage(id) {
      const m = chat.find((x) => x.id === id);
      return m ? { ...m } : null;
    },
    async chatLeadUpsert(messageId, consent, refCode, intent, followupAt) {
      const m = chat.find((x) => x.id === messageId);
      if (!m?.phone) throw new Error("mensaje sin teléfono");
      let f = fups.find((x) => x.brandId === m.brandId && x.whatsapp === m.phone);
      if (f?.consentAt && Date.now() - Date.parse(f.consentAt) < 7 * 86400_000) {
        m.leadId = f.id;
        return null; // ya autorizado hace poco (A11-01/02)
      }
      if (!f) {
        f = { id: randomUUID(), brandId: m.brandId, campaignId: m.campaignId, whatsapp: m.phone, refCode, intent, createdAt: new Date().toISOString(), state: null, nextAt: 0, consent };
        fups.push(f);
        await this.createLead({ requestId: randomUUID(), brandId: m.brandId, campaignId: m.campaignId, email: null, whatsapp: m.phone, consentText: consent });
      }
      f.intent = intent;
      f.consentAt = new Date().toISOString();
      f.attempts = 0;
      if (f.state !== "enviado" && f.state !== "compro") {
        f.state = followupAt ? "pendiente" : null;
        f.nextAt = followupAt?.getTime() ?? 0;
      }
      m.leadId = f.id;
      return f.refCode;
    },
    async listChat(page, pageSize, filter) {
      const list = chat.filter((m) => filter === "todos" || (filter === "telefono" ? m.phone : m.intent === filter));
      return {
        page, pageSize, total: list.length,
        items: list.slice((page - 1) * pageSize, page * pageSize).map((m) => {
          const f = fups.find((x) => x.id === m.leadId);
          const d = drafts.find((x) => x.id === m.campaignId);
          return {
            ...m, campaign: d?.internalName ?? "", slug: d?.slug ?? "",
            lead: f ? { refCode: f.refCode, followupState: f.state, followupAt: f.at ?? null, followupError: f.error ?? null, lastVisitAt: f.visit ?? null, orders: orders.filter((o) => o.refCode === f.refCode).length } : null,
          };
        }),
      };
    },
    async claimFollowups(limit, leaseSeconds, owner) {
      const now = Date.now();
      const due = fups.filter((f) => f.state === "pendiente" && f.nextAt <= now && (f.lock ?? 0) < now).slice(0, limit);
      for (const f of due) Object.assign(f, { lock: now + leaseSeconds * 1000, owner });
      return due.map(({ id, brandId, campaignId, whatsapp, refCode, intent, consentAt, createdAt }) => ({ id, brandId, campaignId, whatsapp, refCode, intent, consentAt: consentAt ?? createdAt }));
    },
    async finishFollowup(leadId, owner, state, error, retrySeconds) {
      const f = fups.find((x) => x.id === leadId);
      if (!f || f.owner !== owner) return false;
      const attempts = (f.attempts ?? 0) + (["enviado", "pendiente", "fallido", "revisar"].includes(state) ? 1 : 0);
      Object.assign(f, {
        attempts, state: state === "pendiente" && attempts >= 3 ? "fallido" : state, error: error ?? null, lock: 0, owner: undefined,
        ...(state === "enviado" ? { at: new Date().toISOString() } : {}),
        ...(state === "pendiente" ? { nextAt: Date.now() + Math.max(retrySeconds ?? 900, 60) * 1000 } : {}),
      });
      return true;
    },
    async refBelongs(refCode, brandId) {
      return fups.some((f) => f.refCode === refCode && f.brandId === brandId);
    },
    async hasOrderSince(brandId, whatsapp, since) {
      const tel = whatsapp.slice(-10);
      return orders.some((o) => o.brandId === brandId && o.telefono.slice(-10) === tel && o.createdAt >= since);
    },
    async markRefVisit(refCode) {
      const f = fups.find((x) => x.refCode === refCode);
      if (f) f.visit = new Date().toISOString();
      return Boolean(f);
    },
    async campaignSlugById(id) {
      const d = drafts.find((x) => x.id === id);
      return d ? { slug: d.slug, experience: normalizeExperience(d.experience), product: d.product.name, brand: d.brand.name, storeKey: brandKeys.get(d.brand.id!) ?? null } : null;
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

    async brandInfo(brandId) {
      const d = drafts.find((x) => x.brand.id === brandId);
      return d ? { id: brandId, name: d.brand.name, whatsapp: d.brand.whatsapp, storeKey: null } : null;
    },
    async listCampaigns(): Promise<CampaignSummary[]> {
      return drafts.map((d) => ({
        id: d.id!,
        slug: d.slug,
        internalName: d.internalName,
        brand: d.brand.name,
        brandId: d.brand.id ?? "",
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
