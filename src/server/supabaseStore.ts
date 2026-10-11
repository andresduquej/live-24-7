// Implementación sobre la API REST de Supabase (PostgREST) con la secret key.
// Solo se usa en el servidor. Sin dependencias: fetch nativo.
import { InvalidDataError, NotFoundError, SlugTakenError } from "./types.ts";
import type { CampaignDraft, CampaignStatus, CampaignSummary } from "../lib/campaignDraft.ts";
import { normalizeExperience } from "../lib/experience.ts";
import { normalizeOptions, type OrderItem } from "../lib/pricing.ts";
import type {
  CampaignMetrics,
  NewEvent,
  NewOrder,
  OrderPage,
  LeadPage,
  OrderStatus,
  Store,
  StoredCampaign,
  StoredOrder,
} from "./types.ts";

type Fetch = typeof fetch;

export class StoreError extends Error {}
/** El código de pedido aleatorio ya existe: generar otro y reintentar. */
export class CodeConflictError extends StoreError {}

type Row = Record<string, unknown>;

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
    };
  }

  return {
    kind: "supabase",

    async getPublishedCampaign(slug) {
      const q =
        "campaigns?select=id,brand_id,slug,mux_playback_id,video_src,youtube_id,poster_url,start_seconds,show_form,show_whatsapp,experience," +
        "products!inner(name,description,price_cop,active,options),brands(name,whatsapp),scheduled_comments(at_second,display_name,body,kind)" +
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
    async claimConversion(orderId) {
      const res = await call("rpc/order_claim_conversion", { method: "POST", body: JSON.stringify({ p_order: orderId }) });
      const v = await json<number | null>(res, "conversión");
      return v === null ? null : Number(v);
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

    async listCampaigns(): Promise<CampaignSummary[]> {
      const rows = await json<Row[]>(
        await call("campaigns?select=id,slug,internal_name,status,brands(name),products(name,price_cop)&order=created_at.desc&limit=500"),
        "campañas",
      );
      return rows.map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        internalName: String(r.internal_name),
        status: r.status as CampaignStatus,
        brand: String((r.brands as Row).name),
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
