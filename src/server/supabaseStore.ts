// Implementación sobre la API REST de Supabase (PostgREST) con la secret key.
// Solo se usa en el servidor. Sin dependencias: fetch nativo.
import { InvalidDataError, NotFoundError, SlugTakenError } from "./types.ts";
import type { CampaignDraft, CampaignStatus, CampaignSummary } from "../lib/campaignDraft.ts";
import { normalizeExperience } from "../lib/experience.ts";
import { normalizeOptions, type OrderItem } from "../lib/pricing.ts";
import type {
  BrandDomain,
  CampaignMetrics,
  NewEvent,
  NewOrder,
  OrderPage,
  LeadPage,
  OrderStatus,
  Store,
  StoredCampaign,
  StoredOrder,
  StoreFields,
  OutboxRow,
  ChatIntent,
  SuppressionState,
} from "./types.ts";

type Fetch = typeof fetch;

export class StoreError extends Error {}
/** El código de pedido aleatorio ya existe: generar otro y reintentar. */
export class CodeConflictError extends StoreError {}

type Row = Record<string, unknown>;

const DOMAIN_COLS = "live_domain,live_domain_token,live_domain_set_at,live_domain_verified_at,live_domain_active_at,live_domain_fail_at";
const DOMAIN_RE = /^[a-z0-9.-]{3,253}$/;
const toDomain = (r: Row): BrandDomain => ({
  domain: String(r.live_domain), token: String(r.live_domain_token ?? ""), setAt: String(r.live_domain_set_at ?? new Date(0).toISOString()),
  verifiedAt: (r.live_domain_verified_at as string) ?? null, activeAt: (r.live_domain_active_at as string) ?? null, failAt: (r.live_domain_fail_at as string) ?? null,
});

export function createSupabaseStore(opts: { restUrl: string; key: string; fetch?: Fetch; timeoutMs?: number }): Store {
  const f = opts.fetch ?? fetch;
  const base = opts.restUrl.replace(/\/$/, "");

  async function call(path: string, init: RequestInit & { prefer?: string } = {}): Promise<Response> {
    const headers: Record<string, string> = { apikey: opts.key, accept: "application/json" };
    if (init.body) headers["content-type"] = "application/json";
    if (init.prefer) headers.prefer = init.prefer;
    // Tiempo límite (A-007 A7-05): si la base se cuelga, se falla rápido (y el panel niega) en vez de colgarse.
    const res = await f(`${base}/${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers as object) },
      signal: init.signal ?? AbortSignal.timeout(opts.timeoutMs ?? 8000),
    });
    return res;
  }

  async function json<T>(res: Response, what: string): Promise<T> {
    if (!res.ok) throw new StoreError(`${what}: HTTP ${res.status}`); // sin cuerpo: no filtrar detalles internos
    return (await res.json()) as T;
  }

  function toOrder(r: Row): StoredOrder {
    return {
      id: String(r.id),
      requestId: String(r.request_id),
      code: String(r.code),
      campaignId: String(r.campaign_id),
      brandId: String(r.brand_id),
      producto: String(r.product_name),
      priceCop: Number(r.price_cop),
      nombres: String(r.nombres),
      telefono: String(r.telefono),
      departamento: String(r.departamento),
      municipio: String(r.municipio),
      direccion: String(r.direccion),
      complemento: String(r.complemento ?? ""),
      correo: r.correo ? String(r.correo) : "",
      status: r.status as OrderStatus,
      createdAt: String(r.created_at),
      quantity: Number(r.quantity ?? 1),
      items: Array.isArray(r.items) ? (r.items as OrderItem[]) : [],
      discountCop: Number(r.discount_cop ?? 0),
      extrasCop: Number(r.extras_cop ?? 0),
      totalCop: Number(r.total_cop ?? r.price_cop),
      upsellName: r.upsell_name ? String(r.upsell_name) : null,
      upsellCop: Number(r.upsell_cop ?? 0),
      daneCode: r.dane_code ? String(r.dane_code) : null,
      consentStoreVersion: r.consent_store_version ? String(r.consent_store_version) : null,
      consent: r.consent_text ? { text: String(r.consent_text), version: String(r.consent_version ?? ""), at: String(r.consent_at ?? "") } : undefined,
      storeState: (r.store_state as StoredOrder["storeState"]) ?? null,
      storeCode: (r.store_code as string) ?? null,
      storeStatus: (r.store_status as string) ?? null,
      storeTotalCop: r.store_total_cop == null ? null : Number(r.store_total_cop),
      storeError: (r.store_error as string) ?? null,
      storeGuide: (r.store_guide as string) ?? null,
      storeCarrier: (r.store_carrier as string) ?? null,
      storeTrackingUrl: (r.store_tracking_url as string) ?? null,
      storeCheckedAt: (r.store_checked_at as string) ?? null,
      suppressedAt: (r.suppressed_at as string) ?? null,
    };
  }
  const isId = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
  const storeCols = (f: StoreFields & { status?: OrderStatus }) => {
    const m: Record<string, unknown> = {};
    const map: [keyof typeof f, string][] = [
      ["storeState", "store_state"], ["storeCode", "store_code"], ["storeStatus", "store_status"], ["storeTotalCop", "store_total_cop"],
      ["storeError", "store_error"], ["storeGuide", "store_guide"], ["storeCarrier", "store_carrier"],
      ["storeTrackingUrl", "store_tracking_url"], ["storeCheckedAt", "store_checked_at"], ["status", "status"],
    ];
    for (const [k, col] of map) if (f[k] !== undefined) m[col] = f[k];
    return m;
  };
  const toOutbox = (r: Row): OutboxRow => ({
    orderId: String(r.order_id), brandId: String(r.brand_id), body: (r.body as Record<string, unknown>) ?? null,
    attempts: Number(r.attempts ?? 0), createdAt: String(r.created_at), retryFrom: (r.retry_from as string) ?? null,
  });

  return {
    kind: "supabase",

    async getPublishedCampaign(slug) {
      const q =
        "campaigns?select=id,brand_id,slug,mux_playback_id,video_src,youtube_id,poster_url,start_seconds,show_form,show_whatsapp,experience," +
        "products!inner(name,description,price_cop,active,options),brands(name,whatsapp,store_key),scheduled_comments(at_second,display_name,body,kind)" +
        `&slug=eq.${encodeURIComponent(slug)}&status=eq.published&products.active=eq.true&limit=1`;
      const rows = await json<Row[]>(await call(q), "campaña");
      const r = rows[0];
      if (!r) return null;
      const p = r.products as Row;
      const b = r.brands as Row;
      const muxId = r.mux_playback_id ? String(r.mux_playback_id) : null;
      return {
        id: String(r.id),
        brandId: String(r.brand_id),
        slug: String(r.slug),
        brand: String(b.name),
        video: {
          src: muxId ? `https://stream.mux.com/${muxId}.m3u8` : String(r.video_src ?? ""),
          playbackId: muxId ?? undefined,
          youtubeId: r.youtube_id ? String(r.youtube_id) : undefined,
          poster: r.poster_url ? String(r.poster_url) : undefined,
          startTime: Number(r.start_seconds) || 0,
        },
        product: {
          name: String(p.name),
          priceCop: Number(p.price_cop),
          description: String(p.description ?? ""),
          options: normalizeOptions(p.options, Number(p.price_cop)),
        },
        comments: ((r.scheduled_comments as Row[]) ?? [])
          .map((c) => ({ t: Number(c.at_second), name: String(c.display_name), text: String(c.body), ...(c.kind === "viewer" ? { viewer: true } : {}) }))
          .sort((a, b) => a.t - b.t),
        whatsapp: String(b.whatsapp ?? ""),
        options: { form: Boolean(r.show_form), whatsapp: Boolean(r.show_whatsapp) },
        experience: normalizeExperience(r.experience),
        storeKey: b.store_key ? String(b.store_key) : null,
      } satisfies StoredCampaign;
    },

    async createOrder(o: NewOrder) {
      const body = {
        request_id: o.requestId,
        code: o.code,
        campaign_id: o.campaignId,
        brand_id: o.brandId,
        product_name: o.producto,
        price_cop: o.priceCop,
        nombres: o.nombres,
        telefono: o.telefono,
        departamento: o.departamento,
        municipio: o.municipio,
        direccion: o.direccion,
        complemento: o.complemento,
        correo: o.correo || null,
        quantity: o.quantity ?? 1,
        items: o.items ?? [],
        discount_cop: o.discountCop ?? 0,
        extras_cop: o.extrasCop ?? 0,
        total_cop: o.totalCop ?? o.priceCop * (o.quantity ?? 1) - (o.discountCop ?? 0) + (o.extrasCop ?? 0),
        consent_text: o.consent?.text ?? null,
        consent_version: o.consent?.version ?? null,
        consent_at: o.consent?.at ?? null,
        dane_code: o.daneCode ?? null,
        consent_store_version: o.consentStoreVersion ?? null,
        store_state: o.storeState ?? null,
        store_send_after: o.storeSendAfter ?? null,
        upsell_until: o.upsellUntil ?? null,
        ref_code: o.refCode ?? null,
      };
      // Idempotente: si request_id ya existe, no inserta nada (devuelve []).
      const res = await call("orders?on_conflict=request_id", {
        method: "POST",
        body: JSON.stringify(body),
        prefer: "return=representation,resolution=ignore-duplicates",
      });
      if (res.status === 409) throw new CodeConflictError("código de pedido repetido");
      const rows = await json<Row[]>(res, "crear pedido");
      if (rows[0]) return { order: toOrder(rows[0]), created: true };
      const again = await json<Row[]>(
        await call(`orders?select=*&request_id=eq.${encodeURIComponent(o.requestId)}&deleted_at=is.null&limit=1`),
        "leer pedido",
      );
      if (!again[0]) throw new StoreError("pedido no encontrado tras conflicto");
      return { order: toOrder(again[0]), created: false };
    },

    async findOrderByRequest(requestId) {
      if (!isId(requestId)) return null;
      const r = (await json<Row[]>(await call(`orders?select=*&request_id=eq.${requestId}&deleted_at=is.null&limit=1`), "leer pedido"))[0];
      return r ? toOrder(r) : null;
    },
    async allowSubmit(ipHash, max, windowMs) {
      // Una sola función en la base con bloqueo por IP: atómico bajo concurrencia (A-001 H-03).
      const res = await call("rpc/allow_submit", {
        method: "POST",
        body: JSON.stringify({ p_ip_hash: ipHash, p_max: max, p_window_seconds: Math.ceil(windowMs / 1000) }),
      });
      return (await json<boolean>(res, "límite")) === true;
    },

    async reserveLoginAttempt(key, max, windowMs) {
      const res = await call("rpc/login_reserve", {
        method: "POST",
        body: JSON.stringify({ p_key: key, p_max: max, p_window_seconds: Math.ceil(windowMs / 1000) }),
      });
      const id = await json<number | null>(res, "login");
      return id === null ? null : String(id);
    },
    async releaseLoginAttempt(id) {
      if (!/^\d{1,19}$/.test(id)) return;
      const res = await call("rpc/login_release", { method: "POST", body: JSON.stringify({ p_id: Number(id) }) });
      if (!res.ok) throw new StoreError(`login_release ${res.status}`);
    },
    async revokeSessionHash(tokenHash, expiresAt) {
      const res = await call("rpc/session_revoke", {
        method: "POST",
        body: JSON.stringify({ p_token_hash: tokenHash, p_expires_at: expiresAt.toISOString() }),
      });
      if (!res.ok) throw new StoreError(`session_revoke ${res.status}`);
    },
    async isSessionHashRevoked(tokenHash) {
      const res = await call("rpc/session_is_revoked", { method: "POST", body: JSON.stringify({ p_token_hash: tokenHash }) });
      return (await json<boolean>(res, "sesión")) === true;
    },

    async getOrder(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const rows = await json<Row[]>(await call(`orders?id=eq.${id}&deleted_at=is.null&select=*&limit=1`), "pedido");
      return rows[0] ? toOrder(rows[0]) : null;
    },
    async addUpsell(orderId, name, cop, windowSeconds) {
      const res = await call("rpc/order_add_upsell", {
        method: "POST",
        body: JSON.stringify({ p_order: orderId, p_name: name, p_cop: cop, p_window_seconds: windowSeconds }),
      });
      const v = await json<number | null>(res, "upsell");
      return v === null ? null : Number(v);
    },
    async declineUpsell(orderId) {
      if (!isId(orderId)) return;
      const res = await call("rpc/order_upsell_decline", { method: "POST", body: JSON.stringify({ p_order: orderId }) });
      if (!res.ok) throw new StoreError(`upsell: HTTP ${res.status}`);
    },
    async pendingConversions(olderThanSeconds, limit) {
      const until = new Date(Date.now() - olderThanSeconds * 1000).toISOString();
      const since = new Date(Date.now() - 24 * 3600_000).toISOString();
      const rows = await json<Row[]>(await call(`orders?select=id,campaign_id&capi_sent_at=is.null&deleted_at=is.null&suppressed_at=is.null&status=not.in.(cancelado,rechazado)&created_at=lt.${until}&created_at=gt.${since}&order=created_at.asc&limit=${Math.min(Math.max(limit, 1), 50)}`), "conversiones pendientes");
      return rows.map((r) => ({ id: String(r.id), campaignId: String(r.campaign_id) }));
    },
    async claimConversion(orderId) {
      const res = await call("rpc/order_claim_conversion", { method: "POST", body: JSON.stringify({ p_order: orderId }) });
      const v = await json<number | null>(res, "conversión");
      return v === null ? null : Number(v);
    },
    async releaseOutbox(orderId) {
      if (!/^[0-9a-f-]{36}$/i.test(orderId)) return;
      const res = await call(`store_outbox?order_id=eq.${orderId}&body=is.null&done_at=is.null`, {
        method: "PATCH", body: JSON.stringify({ next_at: new Date().toISOString() }), prefer: "return=minimal",
      });
      if (!res.ok) throw new StoreError(`liberar envío: HTTP ${res.status}`);
    },
    async claimOutbox(limit, leaseSeconds, owner) {
      const res = await call("rpc/outbox_claim", { method: "POST", body: JSON.stringify({ p_limit: limit, p_lease_seconds: leaseSeconds, p_owner: owner }) });
      return (await json<Row[]>(res, "cola")).map(toOutbox);
    },
    async integrationContext(orderId) {
      if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
      const rows = await json<Row[]>(
        await call(`orders?id=eq.${orderId}&deleted_at=is.null&select=*,brands(store_key),campaigns(slug,experience,products(options,price_cop))&limit=1`),
        "contexto",
      );
      const r = rows[0];
      if (!r) return null;
      const c = r.campaigns as Row, p = c.products as Row, b = r.brands as Row;
      return {
        order: toOrder(r),
        storeKey: b?.store_key ? String(b.store_key) : null,
        slug: String(c.slug),
        options: normalizeOptions(p.options, Number(p.price_cop)),
        upsellSku: normalizeExperience(c.experience).form.upsell.sku,
      };
    },
    async freezeOutboxBody(orderId, body, owner) {
      if (!isId(orderId) || !isId(owner)) throw new StoreError("id no válido");
      // A18-01: solo si el envío sigue abierto (una supresión lo cierra y quita el arriendo).
      const res = await call(`store_outbox?order_id=eq.${orderId}&body=is.null&locked_by=eq.${owner}&done_at=is.null`, {
        method: "PATCH", body: JSON.stringify({ body }), prefer: "return=representation",
      });
      const rows = await json<Row[]>(res, "congelar envío");
      if (rows[0]) return rows[0].body as Record<string, unknown>;
      // Otro lo congeló primero (o ya no es nuestro, o se cerró): se usa el que quedó guardado solo si sigue abierto y es nuestro.
      const again = await json<Row[]>(await call(`store_outbox?order_id=eq.${orderId}&select=body,locked_by,done_at`), "leer envío");
      return again[0]?.locked_by === owner && again[0]?.done_at == null ? ((again[0].body as Record<string, unknown>) ?? null) : null;
    },
    async outboxStillMine(orderId, owner) {
      if (!isId(orderId) || !isId(owner)) return false;
      const rows = await json<Row[]>(await call(`store_outbox?order_id=eq.${orderId}&locked_by=eq.${owner}&done_at=is.null&select=order_id`), "barrera de envío");
      return rows.length === 1;
    },
    async finishOutbox(orderId, r, owner) {
      if (!isId(orderId) || (owner && !isId(owner))) throw new StoreError("id no válido");
      const res = await call(`store_outbox?order_id=eq.${orderId}${owner ? `&locked_by=eq.${owner}` : ""}`, {
        method: "PATCH",
        body: JSON.stringify({
          attempts: r.attempts, last_error: r.lastError ?? null, locked_until: null, locked_by: null,
          ...(r.clearBody ? { body: null } : {}),
          ...(r.done ? { done_at: new Date().toISOString() } : { next_at: (r.nextAt ?? new Date()).toISOString() }),
        }),
        prefer: "return=minimal",
      });
      if (!res.ok) throw new StoreError(`cerrar envío: HTTP ${res.status}`);
    },
    async retryOutbox(orderId) {
      if (!isId(orderId)) return false;
      const now = new Date().toISOString();
      const o = (await json<Row[]>(await call(`orders?id=eq.${orderId}&deleted_at=is.null&select=brand_id,store_state,suppressed_at`), "pedido"))[0];
      if (!o || o.suppressed_at || !["sin_enviar", "por_revisar", "config", "pendiente_envio"].includes(String(o.store_state))) return false;
      // Cerrado → se reabre con plazo nuevo; en espera → sale ya; sin fila → se crea.
      let rows = await json<Row[]>(await call(`store_outbox?order_id=eq.${orderId}`, {
        method: "PATCH", body: JSON.stringify({ done_at: null, next_at: now, attempts: 0, last_error: null, retry_from: now, locked_until: null, locked_by: null }),
        prefer: "return=representation",
      }), "reintentar");
      if (!rows.length) {
        rows = await json<Row[]>(await call("store_outbox", {
          method: "POST", body: JSON.stringify({ order_id: orderId, brand_id: o.brand_id, next_at: now, retry_from: now }), prefer: "return=representation",
        }), "crear envío");
      }
      if (rows.length) await this.updateStoreFields(orderId, { storeState: "pendiente_envio", storeError: null });
      return rows.length > 0;
    },
    async updateStoreFields(orderId, f) {
      if (!isId(orderId)) throw new StoreError("id no válido");
      const cols = storeCols(f);
      if (!Object.keys(cols).length) return;
      const res = await call(`orders?id=eq.${orderId}`, { method: "PATCH", body: JSON.stringify({ ...cols, updated_at: new Date().toISOString() }), prefer: "return=minimal" });
      if (!res.ok) throw new StoreError(`estado tienda: HTTP ${res.status}`);
    },
    async ordersToPoll(limit) {
      const since = new Date(Date.now() - 30 * 86400_000).toISOString();
      const before = new Date(Date.now() - 10 * 60_000).toISOString();
      const q = `orders?select=id,request_id,brand_id,brands(store_key)&store_state=eq.enviado&created_at=gt.${since}` +
        `&and=(or(store_status.is.null,store_status.not.in.(entregado,rechazado,cancelado)),or(store_checked_at.is.null,store_checked_at.lt.${before}))` +
        `&order=store_checked_at.asc.nullsfirst&limit=${Math.min(limit, 50)}`;
      const rows = await json<Row[]>(await call(q), "pedidos a consultar");
      return rows.map((r) => ({ id: String(r.id), requestId: String(r.request_id), brandId: String(r.brand_id), storeKey: (r.brands as Row)?.store_key ? String((r.brands as Row).store_key) : null }));
    },
    async brandDomain(brandId) {
      if (!isId(brandId)) return null;
      const r = (await json<Row[]>(await call(`brands?id=eq.${brandId}&select=${DOMAIN_COLS}`), "dominio"))[0];
      return r?.live_domain ? toDomain(r) : null;
    },
    async setBrandDomain(brandId, domain, token) {
      if (!isId(brandId) || (domain && !DOMAIN_RE.test(domain))) return false;
      if (domain) {
        // A14-01: solo bloquea un dominio que otra marca ya VERIFICÓ (registrarlo primero no lo aparta).
        const taken = await json<Row[]>(await call(`brands?select=id&live_domain=eq.${domain}&live_domain_verified_at=not.is.null&id=neq.${brandId}&limit=1`), "dominio");
        if (taken.length) return false;
      }
      const res = await call(`brands?id=eq.${brandId}`, {
        method: "PATCH", prefer: "return=minimal",
        body: JSON.stringify({
          live_domain: domain, live_domain_token: domain ? token : null, live_domain_set_at: domain ? new Date().toISOString() : null,
          live_domain_verified_at: null, live_domain_active_at: null, live_domain_fail_at: null,
        }),
      });
      if (res.status === 409) return false;
      if (!res.ok) throw new StoreError(`dominio: HTTP ${res.status}`);
      return true;
    },
    async patchDomain(brandId, domain, patch) {
      if (!isId(brandId) || !DOMAIN_RE.test(domain)) return false;
      const body: Row = {};
      if (patch.setAt !== undefined) body.live_domain_set_at = patch.setAt;
      if (patch.verifiedAt !== undefined) body.live_domain_verified_at = patch.verifiedAt;
      if (patch.activeAt !== undefined) body.live_domain_active_at = patch.activeAt;
      if (patch.failAt !== undefined) body.live_domain_fail_at = patch.failAt;
      const res = await call(`brands?id=eq.${brandId}&live_domain=eq.${domain}&select=id`, { method: "PATCH", prefer: "return=representation", body: JSON.stringify(body) });
      if (res.status === 409) return false; // único entre verificados: otra marca ya lo verificó
      return (await json<Row[]>(res, "dominio")).length > 0;
    },
    async activeDomains() {
      const rows = await json<Row[]>(await call("brands?select=id,live_domain&live_domain_active_at=not.is.null&live_domain=not.is.null"), "dominios");
      return rows.map((r) => ({ domain: String(r.live_domain), brandId: String(r.id) }));
    },
    async domainsToCheck(pendingDays) {
      const since = new Date(Date.now() - pendingDays * 86_400_000).toISOString();
      const rows = await json<Row[]>(
        await call(`brands?select=id,${DOMAIN_COLS}&live_domain=not.is.null&or=(live_domain_verified_at.not.is.null,live_domain_set_at.gt.${since})&limit=500`),
        "dominios",
      );
      return rows.map((r) => ({ ...toDomain(r), brandId: String(r.id) }));
    },
    async latestPublishedSlug(brandId) {
      if (!isId(brandId)) return null;
      const r = (await json<Row[]>(await call(`campaigns?brand_id=eq.${brandId}&status=eq.published&select=slug&order=created_at.desc&limit=1`), "campaña"))[0];
      return r ? String(r.slug) : null;
    },
    async integratedBrands() {
      const rows = await json<Row[]>(await call("brands?select=id,store_key&store_key=not.is.null"), "marcas");
      return rows.map((r) => ({ id: String(r.id), storeKey: String(r.store_key) }));
    },
    async suppressSigned(sigHash, ttlSeconds, brandId, orderCode, phone) {
      const res = await call("rpc/suppress_signed", {
        method: "POST", body: JSON.stringify({ p_hash: sigHash, p_ttl_seconds: ttlSeconds, p_brand: brandId, p_order_code: orderCode, p_phone: phone }),
      });
      if (!res.ok && /^22/.test(String(((await res.clone().json().catch(() => ({}))) as Row).code ?? ""))) throw new InvalidDataError("titular no válido"); // A18-02
      const v = await json<number | null>(res, "supresión");
      return v === null ? null : Number(v);
    },
    async suppressDirect(brandId, orderCode, phone) {
      if (!isId(brandId)) throw new InvalidDataError("marca");
      const res = await call("rpc/suppress_direct", { method: "POST", body: JSON.stringify({ p_brand: brandId, p_order_code: orderCode, p_phone: phone }) });
      if (!res.ok && /^22/.test(String(((await res.clone().json().catch(() => ({}))) as Row).code ?? ""))) throw new InvalidDataError("titular no válido");
      const r = await json<{ id: string; registros: number; reenvio: boolean }>(res, "supresión");
      return { id: String(r.id), registros: Number(r.registros), reenvio: r.reenvio === true };
    },
    async suppressEmail(brandId, email) {
      if (!isId(brandId)) throw new InvalidDataError("marca");
      const res = await call("rpc/suppress_email", { method: "POST", body: JSON.stringify({ p_brand: brandId, p_email: email }) });
      if (!res.ok && /^22/.test(String(((await res.clone().json().catch(() => ({}))) as Row).code ?? ""))) throw new InvalidDataError("correo no válido");
      const r = await json<{ id: string; registros: number; pedidos: number }>(res, "supresión");
      return { id: String(r.id), registros: Number(r.registros), pedidos: Number(r.pedidos) };
    },
    async claimSuppressions(limit, leaseSeconds, owner) {
      const rows = await json<Row[]>(
        await call("rpc/suppression_claim", { method: "POST", body: JSON.stringify({ p_limit: limit, p_lease_seconds: leaseSeconds, p_owner: owner }) }),
        "reenvío de supresiones",
      );
      return rows.map((r) => ({
        id: String(r.id), brandId: String(r.brand_id), storeKey: r.store_key ? String(r.store_key) : null,
        pedidoLive: r.pedido_live ? String(r.pedido_live) : null, whatsapp: r.whatsapp ? String(r.whatsapp) : null,
        attempts: Number(r.attempts), createdAt: String(r.created_at), retryFrom: r.retry_from ? String(r.retry_from) : null,
      }));
    },
    async finishSuppression(id, owner, f) {
      const res = await call("rpc/suppression_finish", {
        method: "POST",
        body: JSON.stringify({
          p_id: id, p_owner: owner, p_state: f.state, p_attempts: f.attempts, p_next_at: f.nextAt?.toISOString() ?? null,
          p_error: f.error ?? null, p_request: f.request ?? null, p_deadline: f.deadline ?? null,
        }),
      });
      return (await json<boolean>(res, "reenvío de supresiones")) === true;
    },
    async retrySuppression(id) {
      if (!isId(id)) return false;
      return (await json<boolean>(await call("rpc/suppression_retry", { method: "POST", body: JSON.stringify({ p_id: id }) }), "reintento")) === true;
    },
    async listSuppressions(limit) {
      const n = Math.max(1, Math.min(200, Math.floor(limit)));
      const rows = await json<Row[]>(
        await call(`store_suppressions?select=id,brand_id,kind,pedido_live,whatsapp,local_records,state,attempts,last_error,store_request,store_deadline,created_at,sent_at,brands(name)&order=created_at.desc&limit=${n}`),
        "supresiones",
      );
      return rows.map((r) => ({
        id: String(r.id), brandId: String(r.brand_id), brand: String((r.brands as Row | null)?.name ?? ""), kind: r.kind === "pedido" ? "pedido" as const : r.kind === "correo" ? "correo" as const : "whatsapp" as const,
        subject: r.pedido_live ? String(r.pedido_live) : r.whatsapp ? String(r.whatsapp) : null, localRecords: Number(r.local_records),
        state: String(r.state) as SuppressionState, attempts: Number(r.attempts), lastError: r.last_error ? String(r.last_error) : null,
        storeRequest: r.store_request ? String(r.store_request) : null, storeDeadline: r.store_deadline ? String(r.store_deadline) : null,
        createdAt: String(r.created_at), sentAt: r.sent_at ? String(r.sent_at) : null,
      }));
    },
    async useNonce(sigHash, ttlSeconds) {
      const res = await call("rpc/nonce_use", { method: "POST", body: JSON.stringify({ p_hash: sigHash, p_ttl_seconds: ttlSeconds }) });
      return (await json<boolean>(res, "firma")) === true;
    },
    async suppressSubject(brandId, orderCode, phone) {
      const res = await call("rpc/suppress_subject", { method: "POST", body: JSON.stringify({ p_brand: brandId, p_order_code: orderCode, p_phone: phone }) });
      return Number(await json<number>(res, "supresión"));
    },
    async createChatMessage(m) {
      const res = await call("chat_messages", {
        method: "POST", prefer: "return=representation",
        body: JSON.stringify({
          campaign_id: m.campaignId, brand_id: m.brandId, session_hash: m.sessionHash, viewer_name: m.viewerName, body: m.body,
          phone: m.phone, email: m.email, intent: m.intent, at_second: m.atSecond,
        }),
      });
      return String((await json<Row[]>(res, "chat"))[0].id);
    },
    async getChatMessage(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const r = (await json<Row[]>(await call(`chat_messages?id=eq.${id}&limit=1`), "chat"))[0];
      if (!r) return null;
      return {
        id: String(r.id), campaignId: String(r.campaign_id), brandId: String(r.brand_id), sessionHash: (r.session_hash as string) ?? null,
        viewerName: String(r.viewer_name), body: String(r.body), phone: (r.phone as string) ?? null, email: (r.email as string) ?? null,
        intent: r.intent as ChatIntent, atSecond: r.at_second == null ? null : Number(r.at_second),
      };
    },
    async chatLeadUpsert(messageId, consent, refCode, intent, followupAt) {
      const res = await call("rpc/chat_lead_upsert", {
        method: "POST",
        body: JSON.stringify({ p_message: messageId, p_consent: consent, p_ref: refCode, p_intent: intent, p_followup_at: followupAt?.toISOString() ?? null }),
      });
      const v = await json<string | null>(res, "autorizar");
      return v === null ? null : String(v);
    },
    async listChat(page, pageSize, filter) {
      const from = (page - 1) * pageSize;
      const f = filter === "todos" ? "" : filter === "telefono" ? "&phone=not.is.null" : `&intent=eq.${filter}`;
      const res = await call(
        `chat_messages?select=*,campaigns(internal_name,slug),leads(ref_code,followup_state,followup_at,followup_error,last_visit_at)&order=created_at.desc,id.desc${f}`,
        { prefer: "count=exact", headers: { range: `${from}-${from + pageSize - 1}`, "range-unit": "items" } },
      );
      const total = Number(res.headers.get("content-range")?.split("/")[1] ?? 0);
      const rows = res.status === 416 ? [] : await json<Row[]>(res, "chat");
      const refs = rows.map((r) => (r.leads as Row | null)?.ref_code).filter(Boolean) as string[];
      const counts = new Map<string, number>();
      if (refs.length) {
        const os = await json<Row[]>(await call(`orders?select=ref_code&ref_code=in.(${refs.join(",")})&deleted_at=is.null`), "conversiones");
        for (const o of os) counts.set(String(o.ref_code), (counts.get(String(o.ref_code)) ?? 0) + 1);
      }
      return {
        page, pageSize, total,
        items: rows.map((r) => {
          const l = r.leads as Row | null, c = r.campaigns as Row;
          return {
            id: String(r.id), campaignId: String(r.campaign_id), brandId: String(r.brand_id), sessionHash: (r.session_hash as string) ?? null,
            viewerName: String(r.viewer_name), body: String(r.body), phone: (r.phone as string) ?? null, email: (r.email as string) ?? null,
            intent: r.intent as ChatIntent, atSecond: r.at_second == null ? null : Number(r.at_second), createdAt: String(r.created_at),
            campaign: String(c?.internal_name ?? ""), slug: String(c?.slug ?? ""),
            lead: l
              ? {
                  refCode: (l.ref_code as string) ?? null, followupState: (l.followup_state as string) ?? null, followupAt: (l.followup_at as string) ?? null,
                  followupError: (l.followup_error as string) ?? null, lastVisitAt: (l.last_visit_at as string) ?? null,
                  orders: l.ref_code ? counts.get(String(l.ref_code)) ?? 0 : 0,
                }
              : null,
          };
        }),
      };
    },
    async claimFollowups(limit, leaseSeconds, owner) {
      const res = await call("rpc/followup_claim", { method: "POST", body: JSON.stringify({ p_limit: limit, p_lease_seconds: leaseSeconds, p_owner: owner }) });
      return (await json<Row[]>(res, "seguimiento")).map((r) => ({
        id: String(r.id), brandId: String(r.brand_id), campaignId: (r.campaign_id as string) ?? null, whatsapp: String(r.whatsapp),
        refCode: String(r.ref_code), intent: (r.intent as ChatIntent) ?? null, consentAt: String(r.chat_consent_at ?? r.created_at),
      }));
    },
    async finishFollowup(leadId, owner, state, error, retrySeconds) {
      const res = await call("rpc/followup_finish", {
        method: "POST",
        body: JSON.stringify({ p_lead: leadId, p_owner: owner, p_state: state, p_error: error ?? null, p_retry_seconds: retrySeconds ?? 900 }),
      });
      return (await json<boolean>(res, "seguimiento")) === true;
    },
    async refBelongs(refCode, brandId) {
      if (!/^[a-z0-9]{10}$/.test(refCode) || !isId(brandId)) return false;
      return (await json<Row[]>(await call(`leads?select=id&ref_code=eq.${refCode}&brand_id=eq.${brandId}&limit=1`), "enlace")).length > 0;
    },
    async hasOrderSince(brandId, whatsapp, since) {
      const tel = whatsapp.slice(-10);
      const rows = await json<Row[]>(
        await call(`orders?select=id&brand_id=eq.${brandId}&created_at=gte.${encodeURIComponent(since)}&telefono=in.(${tel},57${tel})&deleted_at=is.null&limit=1`),
        "compras",
      );
      return rows.length > 0;
    },
    async markRefVisit(refCode) {
      if (!/^[a-z0-9]{10}$/.test(refCode)) return false;
      const res = await call("rpc/ref_visit", { method: "POST", body: JSON.stringify({ p_ref: refCode }) });
      return (await json<boolean | null>(res, "visita")) === true;
    },
    async campaignSlugById(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const r = (await json<Row[]>(await call(`campaigns?id=eq.${id}&select=slug,experience,products(name),brands(name,store_key)&limit=1`), "campaña"))[0];
      if (!r) return null;
      const b = r.brands as Row;
      return { slug: String(r.slug), experience: normalizeExperience(r.experience), product: String((r.products as Row).name), brand: String(b.name), storeKey: b.store_key ? String(b.store_key) : null };
    },
    async createLead(l) {
      const res = await call("leads?on_conflict=request_id", {
        method: "POST",
        prefer: "resolution=ignore-duplicates,return=representation",
        body: JSON.stringify({
          request_id: l.requestId, brand_id: l.brandId, campaign_id: l.campaignId,
          email: l.email, whatsapp: l.whatsapp, consent_text: l.consentText,
        }),
      });
      // 409: ese WhatsApp o correo ya está inscrito en la marca (A-008 H-06) → no se duplica.
      if (res.status === 409) return { created: false };
      const rows = await json<Row[]>(res, "contacto");
      return { created: rows.length === 1 };
    },
    async listLeads(page, pageSize): Promise<LeadPage> {
      const from = (page - 1) * pageSize;
      const res = await call(`leads?select=*,brands(name),campaigns(internal_name)&order=created_at.desc,id.desc`, {
        prefer: "count=exact",
        headers: { range: `${from}-${from + pageSize - 1}`, "range-unit": "items" },
      });
      if (!res.ok && res.status !== 416) throw new StoreError(`contactos: HTTP ${res.status}`);
      const rows = res.status === 416 ? [] : ((await res.json()) as Row[]);
      const items = rows.map((r) => ({
        id: String(r.id), requestId: String(r.request_id), brandId: String(r.brand_id), campaignId: String(r.campaign_id ?? ""),
        email: r.email ? String(r.email) : null, whatsapp: r.whatsapp ? String(r.whatsapp) : null,
        consentText: String(r.consent_text), createdAt: String(r.created_at),
        brand: String((r.brands as Row | null)?.name ?? ""), campaign: String((r.campaigns as Row | null)?.internal_name ?? ""),
      }));
      const total = Number((res.headers.get("content-range") ?? "*/0").split("/")[1]) || 0;
      return { items, total, page, pageSize };
    },

    async recordEvent(e: NewEvent) {
      const res = await call("events", {
        method: "POST",
        body: JSON.stringify({ campaign_id: e.campaignId, session_id: e.sessionId, type: e.type, at_second: e.atSecond }),
        prefer: "return=minimal",
      });
      if (!res.ok) throw new StoreError(`evento: HTTP ${res.status}`);
    },

    async listOrders(page, pageSize): Promise<OrderPage> {
      const from = (page - 1) * pageSize;
      const res = await call(`orders?select=*&deleted_at=is.null&order=created_at.desc,id.desc`, {
        prefer: "count=exact",
        headers: { range: `${from}-${from + pageSize - 1}`, "range-unit": "items" },
      });
      if (!res.ok && res.status !== 416) throw new StoreError(`pedidos: HTTP ${res.status}`);
      const items = res.status === 416 ? [] : ((await res.json()) as Row[]).map(toOrder);
      const total = Number((res.headers.get("content-range") ?? "*/0").split("/")[1]) || 0;
      return { items, total, page, pageSize };
    },

    async setOrderStatus(id, status) {
      const res = await call(`orders?id=eq.${encodeURIComponent(id)}&deleted_at=is.null`, {
        method: "PATCH",
        body: JSON.stringify({ status }), // updated_at y el historial los pone el trigger
        prefer: "return=representation",
      });
      const rows = await json<Row[]>(res, "estado");
      return rows.length === 1;
    },
      async campaignMetrics(since: Date): Promise<CampaignMetrics[]> {
      const rows = await json<Row[]>(
        await call("rpc/campaign_metrics", { method: "POST", body: JSON.stringify({ p_since: since.toISOString() }) }),
        "métricas",
      );
      return rows.map((r) => ({
        campaignId: String(r.campaign_id),
        slug: String(r.slug),
        internalName: String(r.internal_name),
        brand: String(r.brand),
        status: String(r.status),
        visitas: Number(r.visitas),
        reproducciones: Number(r.reproducciones),
        minutos: Number(r.minutos),
        finalizaron: Number(r.finalizaron),
        clicTienda: Number(r.clic_tienda),
        formularios: Number(r.formularios),
        clicWhatsapp: Number(r.clic_whatsapp),
        pedidos: Number(r.pedidos),
      }));
    },

    async brandLiveSummary(brandId, since, until) {
      if (!isId(brandId)) return [];
      const rows = await json<Row[]>(
        await call("rpc/brand_live_summary", { method: "POST", body: JSON.stringify({ p_brand: brandId, p_since: since.toISOString(), p_until: until.toISOString() }) }),
        "resumen de lives",
      );
      return rows.map((r) => ({
        slug: String(r.slug), nombre: String(r.nombre), estado: String(r.estado), visitas: Number(r.visitas), pedidos: Number(r.pedidos),
        ventasCop: Number(r.ventas_cop), upsellPct: Number(r.upsell_pct), creado: String(r.creado),
      }));
    },

    async brandLiveSummaryV2(brandId, since, until) {
      if (!isId(brandId)) return [];
      const rows = await json<Row[]>(
        await call("rpc/brand_live_summary_v2", { method: "POST", body: JSON.stringify({ p_brand: brandId, p_since: since.toISOString(), p_until: until.toISOString() }) }),
        "resumen de lives",
      );
      return rows.map((r) => ({
        campanaId: String(r.campana_id), slug: String(r.slug), nombre: String(r.nombre), estado: String(r.estado), visitas: Number(r.visitas),
        porRevisar: Number(r.por_revisar), rechazadosTienda: Number(r.rechazados_tienda), sinEnviar: Number(r.sin_enviar), actualizado: new Date(String(r.actualizado)).toISOString(),
      }));
    },
    async brandInfo(brandId) {
      if (!isId(brandId)) return null;
      const r = (await json<Row[]>(await call(`brands?id=eq.${brandId}&select=id,name,whatsapp,store_key`), "marca"))[0];
      return r ? { id: String(r.id), name: String(r.name), whatsapp: String(r.whatsapp ?? ""), storeKey: r.store_key ? String(r.store_key) : null } : null;
    },
    async listCampaigns(): Promise<CampaignSummary[]> {
      const rows = await json<Row[]>(
        await call("campaigns?select=id,slug,internal_name,status,brand_id,brands(name),products(name,price_cop)&order=created_at.desc&limit=500"),
        "campañas",
      );
      return rows.map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        internalName: String(r.internal_name),
        status: r.status as CampaignStatus,
        brand: String((r.brands as Row).name),
        brandId: String(r.brand_id),
        product: String((r.products as Row).name),
        priceCop: Number((r.products as Row).price_cop),
      }));
    },

    async getCampaignDraft(id): Promise<CampaignDraft | null> {
      const rows = await json<Row[]>(
        await call(
          `campaigns?id=eq.${encodeURIComponent(id)}&select=*,brands(id,name,whatsapp),products(id,name,description,price_cop,active,options),scheduled_comments(at_second,display_name,body,kind)&limit=1`,
        ),
        "campaña",
      );
      const r = rows[0];
      if (!r) return null;
      const b = r.brands as Row;
      const p = r.products as Row;
      return {
        id: String(r.id),
        brand: { id: String(b.id), name: String(b.name), whatsapp: String(b.whatsapp ?? "") },
        product: {
          id: String(p.id),
          name: String(p.name),
          description: String(p.description ?? ""),
          priceCop: Number(p.price_cop),
          active: Boolean(p.active),
          options: normalizeOptions(p.options, Number(p.price_cop)),
        },
        slug: String(r.slug),
        internalName: String(r.internal_name),
        muxPlaybackId: String(r.mux_playback_id ?? ""),
        videoSrc: String(r.video_src ?? ""),
        youtubeId: String(r.youtube_id ?? ""),
        posterUrl: String(r.poster_url ?? ""),
        startSeconds: Number(r.start_seconds) || 0,
        showForm: Boolean(r.show_form),
        showWhatsapp: Boolean(r.show_whatsapp),
        status: r.status as CampaignStatus,
        comments: ((r.scheduled_comments as Row[]) ?? [])
          .map((c) => ({ t: Number(c.at_second), name: String(c.display_name), text: String(c.body), ...(c.kind === "viewer" ? { viewer: true } : {}) }))
          .sort((a, b) => a.t - b.t),
        experience: normalizeExperience(r.experience),
      };
    },

    async saveCampaign(d: CampaignDraft): Promise<string> {
      const p = {
        id: d.id ?? "",
        brand: { id: d.brand.id ?? "", name: d.brand.name.trim(), whatsapp: d.brand.whatsapp },
        product: {
          id: d.product.id ?? "",
          name: d.product.name.trim(),
          description: d.product.description,
          price_cop: d.product.priceCop,
          active: d.product.active,
          options: normalizeOptions(d.product.options, d.product.priceCop),
        },
        slug: d.slug,
        internal_name: d.internalName.trim(),
        mux_playback_id: d.muxPlaybackId,
        video_src: d.videoSrc,
        youtube_id: d.youtubeId,
        poster_url: d.posterUrl,
        start_seconds: d.startSeconds,
        show_form: d.showForm,
        show_whatsapp: d.showWhatsapp,
        status: d.status,
        comments: d.comments.map((c) => ({ at_second: c.t, display_name: c.name, body: c.text, kind: c.viewer ? "viewer" : "brand" })),
        experience: normalizeExperience(d.experience),
      };
      const res = await call("rpc/save_campaign", { method: "POST", body: JSON.stringify({ p }) });
      if (res.status === 409) throw new SlugTakenError("enlace en uso");
      if (!res.ok) {
        // PostgREST devuelve el código SQL en el cuerpo; P0002 = no existe, clase 22/23 = datos no válidos.
        const code = String(((await res.clone().json().catch(() => ({}))) as Row).code ?? "");
        if (res.status === 404 || code === "P0002") throw new NotFoundError("no existe");
        if (res.status === 400 || /^2[23]/.test(code)) throw new InvalidDataError("datos rechazados por la base");
      }
      return String(await json<string>(res, "guardar campaña"));
    },
  };
}
