// Implementación sobre la API REST de Supabase (PostgREST) con la secret key.
// Solo se usa en el servidor. Sin dependencias: fetch nativo.
import type {
  NewEvent,
  NewOrder,
  OrderPage,
  OrderStatus,
  Store,
  StoredCampaign,
  StoredOrder,
} from "./types.ts";

type Fetch = typeof fetch;

export class StoreError extends Error {}

type Row = Record<string, unknown>;

export function createSupabaseStore(opts: { restUrl: string; key: string; fetch?: Fetch }): Store {
  const f = opts.fetch ?? fetch;
  const base = opts.restUrl.replace(/\/$/, "");

  async function call(path: string, init: RequestInit & { prefer?: string } = {}): Promise<Response> {
    const headers: Record<string, string> = { apikey: opts.key, accept: "application/json" };
    if (init.body) headers["content-type"] = "application/json";
    if (init.prefer) headers.prefer = init.prefer;
    const res = await f(`${base}/${path}`, { ...init, headers: { ...headers, ...(init.headers as object) } });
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
    };
  }

  return {
    kind: "supabase",

    async getPublishedCampaign(slug) {
      const q =
        "campaigns?select=id,brand_id,slug,mux_playback_id,video_src,poster_url,start_seconds,show_form,show_whatsapp," +
        "products(name,description,price_cop),brands(name,whatsapp),scheduled_comments(at_second,display_name,body)" +
        `&slug=eq.${encodeURIComponent(slug)}&status=eq.published&limit=1`;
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
          src: muxId ? `https://stream.mux.com/${muxId}.m3u8` : String(r.video_src),
          playbackId: muxId ?? undefined,
          poster: r.poster_url ? String(r.poster_url) : undefined,
          startTime: Number(r.start_seconds) || 0,
        },
        product: { name: String(p.name), priceCop: Number(p.price_cop), description: String(p.description ?? "") },
        comments: ((r.scheduled_comments as Row[]) ?? [])
          .map((c) => ({ t: Number(c.at_second), name: String(c.display_name), text: String(c.body) }))
          .sort((a, b) => a.t - b.t),
        whatsapp: String(b.whatsapp ?? ""),
        options: { form: Boolean(r.show_form), whatsapp: Boolean(r.show_whatsapp) },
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
      };
      // Idempotente: si request_id ya existe, no inserta nada (devuelve []).
      const res = await call("orders?on_conflict=request_id", {
        method: "POST",
        body: JSON.stringify(body),
        prefer: "return=representation,resolution=ignore-duplicates",
      });
      const rows = await json<Row[]>(res, "crear pedido");
      if (rows[0]) return { order: toOrder(rows[0]), created: true };
      const again = await json<Row[]>(
        await call(`orders?select=*&request_id=eq.${encodeURIComponent(o.requestId)}&limit=1`),
        "leer pedido",
      );
      if (!again[0]) throw new StoreError("pedido no encontrado tras conflicto");
      return { order: toOrder(again[0]), created: false };
    },

    async allowSubmit(ipHash, max, windowMs) {
      const since = new Date(Date.now() - windowMs).toISOString();
      const res = await call(
        `submit_attempts?select=ip_hash&ip_hash=eq.${encodeURIComponent(ipHash)}&created_at=gt.${encodeURIComponent(since)}`,
        { method: "HEAD", prefer: "count=exact" },
      );
      if (!res.ok) throw new StoreError(`límite: HTTP ${res.status}`);
      const total = Number((res.headers.get("content-range") ?? "*/0").split("/")[1]) || 0;
      if (total >= max) return false;
      const ins = await call("submit_attempts", { method: "POST", body: JSON.stringify({ ip_hash: ipHash }), prefer: "return=minimal" });
      if (!ins.ok) throw new StoreError(`límite: HTTP ${ins.status}`);
      return true;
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
      const res = await call(`orders?select=*&deleted_at=is.null&order=created_at.desc`, {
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
        body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
        prefer: "return=representation",
      });
      const rows = await json<Row[]>(res, "estado");
      return rows.length === 1;
    },
  };
}
