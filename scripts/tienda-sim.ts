// Simulador de la tienda (Vendure) según integracion-live-v1 + RESPUESTA-TIENDA-v1 (N2 con la forma de RESPUESTA-5 §2). Solo pruebas.
// Uso:  node --experimental-strip-types scripts/tienda-sim.ts   (puerto 3901, token «tok-sim»)
// Control de pruebas (sin auth, solo local):
//   POST /_sim/estado {clave, estado, guia?, transportadora?, rastreo?}  → simula Pancake/Dropi cambiando el pedido
//   POST /_sim/modo   {caida?: boolean, politica?: "v1"|"v2", zonas?: string[]}            → tienda caída / política nueva
import { createServer, type IncomingMessage, type Server } from "node:http";
import { createHash } from "node:crypto";

export type SimOrder = { codigo: string; estado: string; totalCOP: number; guia: string | null; transportadora: string | null; rastreo: string | null; body: Record<string, unknown> };
export type Sim = { server: Server; url: string; orders: Map<string, { hash: string; order: SimOrder }>; calls: number; close(): Promise<void> };

const BASE = 23000;
const SIZE_EXTRA: Record<string, number> = { XXL: 5000, XXXL: 8000 };
const PACKS: Record<number, number> = { 3: 60000, 6: 108000 };
const UPSELL: Record<string, number> = { "COLLAR-CONCHAS": 12900 };
const POLICIES: Record<string, string> = {
  v1: "Autorizo a Ropa Demo a tratar mis datos para gestionar mi pedido y contactarme por WhatsApp. Política: https://tienda.example/privacidad",
  v2: "Autorizo a Ropa Demo (versión 2) a tratar mis datos para gestionar mi pedido y contactarme por WhatsApp.",
};

function unitPrice(sku: string): number | null {
  if (UPSELL[sku]) return UPSELL[sku];
  if (sku === "GOR-BOR") return 39900;
  const m = /^CAM-TF-([A-Z]{1,4})-[A-Z]{2,6}$/.exec(sku);
  return m ? BASE + (SIZE_EXTRA[m[1]] ?? 0) : null;
}

const read = (req: IncomingMessage) =>
  new Promise<string>((ok) => {
    let s = "";
    req.on("data", (c) => (s += c));
    req.on("end", () => ok(s));
  });

/** Hash del cuerpo normalizado (claves ordenadas), como la tienda (B9). */
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]));
  return v;
}

export function startSim(opts: { port?: number; token?: string } = {}): Promise<Sim> {
  const token = opts.token ?? "tok-sim";
  const orders = new Map<string, { hash: string; order: SimOrder }>();
  let down = false, policy = "v1", prevPolicy = "v1", seq = 1000;
  let zones: string[] = ["88"]; // San Andrés sin envío (como en la prueba de la tienda)
  const hits: number[] = [];
  const sim = { orders, calls: 0 } as Sim;

  const server = createServer(async (req, res) => {
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const url = new URL(req.url ?? "/", "http://sim");
    const raw = await read(req);
    if (url.pathname === "/_sim/estado" && req.method === "POST") {
      const b = JSON.parse(raw || "{}");
      const o = orders.get(b.clave);
      if (!o) return send(404, {});
      Object.assign(o.order, { estado: b.estado ?? o.order.estado, guia: b.guia ?? o.order.guia, transportadora: b.transportadora ?? o.order.transportadora, rastreo: b.rastreo ?? o.order.rastreo });
      return send(200, o.order);
    }
    if (url.pathname === "/_sim/modo" && req.method === "POST") {
      const b = JSON.parse(raw || "{}");
      if (typeof b.caida === "boolean") down = b.caida;
      if (b.politica && POLICIES[b.politica]) [prevPolicy, policy] = [policy, b.politica];
      if (Array.isArray(b.zonas)) zones = b.zonas;
      return send(200, { down, policy });
    }
    sim.calls++;
    if (down) return send(503, { error: "temporal" });
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { error: "token" });
    const now = Date.now();
    while (hits.length && now - hits[0] > 60_000) hits.shift();
    if (hits.push(now) > 60) return send(429, { error: "limite" });

    if (url.pathname === "/integracion/live/politica" && req.method === "GET") return send(200, { texto: POLICIES[policy], version: policy });
    if (url.pathname === "/integracion/live/productos" && req.method === "GET") {
      const colores: [string, string][] = [["Negro", "NEG"], ["Blanco", "BLA"], ["Mandarina", "MAN"]];
      const tallas = ["S", "M", "L", "XL", "XXL", "XXXL"];
      const camiseta = {
        productoId: "12", nombre: "Camiseta tela fría", imagen: "https://picsum.photos/seed/camiseta/600/600", disponibleLive: true, precioBase: BASE,
        variantes: tallas.flatMap((t) => colores.map(([c, k]) => ({ sku: `CAM-TF-${t}-${k}`, nombre: `Camiseta tela fría ${t} ${c}`, talla: t, color: c, precio: BASE + (SIZE_EXTRA[t] ?? 0), disponible: !(t === "XXXL" && k === "MAN") }))),
        paquetes: Object.entries(PACKS).map(([q, total]) => ({ cantidad: Number(q), total, etiqueta: `Pack x${q}` })),
        upsell: { sku: "COLLAR-CONCHAS", nombre: "Collar de conchas", imagen: "https://picsum.photos/seed/collar/400/400", precio: 25000, precioOferta: UPSELL["COLLAR-CONCHAS"], disponible: true, activo: true },
      };
      const gorra = { productoId: "13", nombre: "Gorra bordada", imagen: null, disponibleLive: true, precioBase: 39900, variantes: [{ sku: "GOR-BOR", nombre: "Gorra bordada", talla: "", color: "", precio: 39900, disponible: true }], paquetes: [], upsell: null };
      const list = url.searchParams.get("upsell") === "1" ? [camiseta] : [camiseta, gorra];
      return send(200, list);
    }
    if (url.pathname === "/integracion/live/zonas" && req.method === "GET") return send(200, { version: `z${zones.join(",").length}`, excluidos: zones });

    const m = /^\/integracion\/live\/pedidos(?:\/([^/]+))?$/.exec(url.pathname);
    if (m && req.method === "GET" && m[1]) {
      const o = orders.get(decodeURIComponent(m[1]));
      if (!o) return send(404, { error: "no_existe" });
      const { body: _b, ...pub } = o.order;
      return send(200, { ...pub, actualizado: new Date().toISOString() });
    }
    if (m && req.method === "POST" && !m[1]) {
      const key = String(req.headers["idempotency-key"] ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(key)) return send(422, { error: "datos", detalle: "Idempotency-Key" });
      let b: Record<string, any>;
      try {
        b = JSON.parse(raw);
      } catch {
        return send(422, { error: "datos" });
      }
      const hash = createHash("sha256").update(JSON.stringify(canon(b))).digest("hex");
      const prev = orders.get(key);
      if (prev) return prev.hash === hash ? send(200, prev.order) : send(409, { error: "clave_reutilizada" });
      const v = b.consentimiento?.version;
      if (v !== policy && v !== prevPolicy) return send(422, { error: "politica_desactualizada" });
      if (!/^\d{5}$/.test(b.direccion?.codigoDane ?? "")) return send(422, { error: "datos", detalle: "codigoDane" });
      if (String(b.direccion.codigoDane).startsWith("99")) return send(422, { error: "zona_sin_envio", detalle: "sin envío a ese municipio" });
      let total = 0, units = 0, extras = 0;
      for (const l of b.lineas ?? []) {
        if (String(l.sku).includes("AGOTADO")) return send(422, { error: "sin_stock", detalle: l.sku });
        const p = unitPrice(String(l.sku));
        if (p === null) return send(422, { error: "sku_desconocido", detalle: l.sku });
        if (l.upsell) total += p * l.cantidad;
        else {
          units += l.cantidad;
          extras += (p - BASE) * l.cantidad;
        }
      }
      // paquete_precio_fijo + recargo de tallas (RESPUESTA-LIVE-v1 L-1) + upsell con precio de oferta (L-2)
      total += (PACKS[units] ?? units * BASE) + extras;
      if (total !== b.totalEsperadoCOP) return send(409, { error: "total_distinto", totalCOP: total });
      const order: SimOrder = { codigo: `CC-${++seq}`, estado: "capturado", totalCOP: total, guia: null, transportadora: null, rastreo: null, body: b };
      orders.set(key, { hash, order });
      const { body: _b, ...pub } = order;
      return send(201, pub);
    }
    send(404, { error: "ruta" });
  });

  return new Promise((ok) =>
    server.listen(opts.port ?? 0, "127.0.0.1", () => {
      const addr = server.address() as { port: number };
      sim.server = server;
      sim.url = `http://127.0.0.1:${addr.port}`;
      sim.close = () => new Promise((r) => server.close(() => r()));
      ok(sim);
    }),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startSim({ port: Number(process.env.SIM_PORT ?? 3901) }).then((s) => console.log(`tienda simulada en ${s.url} (token tok-sim)`));
}
