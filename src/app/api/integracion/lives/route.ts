// Resumen de los lives de una marca para la sección «🔴 Live» del panel de la tienda (LIVE-EN-PANEL-TIENDA.md).
// Firma: X-Fecha (±5 min) y X-Firma = HMAC-SHA256 hex de «<X-Fecha>.<ruta con consulta>» con TIENDA_HMAC_<CLAVE>,
// el mismo esquema de la supresión. Es de solo lectura y sin datos de compradores: no se exige firma de un solo uso.
import { NextResponse } from "next/server";
import { clientIp, getStore, hashIp } from "@/server/store";
import { fechaOk, matchBrand } from "@/server/tiendaSignature";
import { publicOrigin } from "@/server/domains";

const ESTADO: Record<string, string> = { published: "publicado", draft: "borrador", paused: "pausado" };
const DAY = 86_400_000;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const fecha = req.headers.get("x-fecha");
  if (!fechaOk(fecha)) return NextResponse.json({ error: "firma_invalida" }, { status: 401 });
  const store = getStore();
  try {
    if (!(await store.allowSubmit("lives:" + hashIp(clientIp(req)), 60, 60_000))) return NextResponse.json({ error: "limite" }, { status: 429 });
    const brand = matchBrand(await store.integratedBrands(), req.headers.get("x-firma"), fecha!, u.pathname + u.search);
    if (!brand) return NextResponse.json({ error: "firma_invalida" }, { status: 401 });
    const now = Date.now();
    const parse = (v: string | null, fb: number) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) && Number.isFinite(Date.parse(v)) ? Date.parse(v) : fb);
    const hasta = parse(u.searchParams.get("hasta"), now);
    const desde = parse(u.searchParams.get("desde"), hasta - 30 * DAY);
    if (desde >= hasta || hasta - desde > 366 * DAY) return NextResponse.json({ error: "datos", detalle: "periodo de 1 a 366 días" }, { status: 422 });
    const origin = (await publicOrigin(store, brand.id)) || u.origin;
    const rows = await store.brandLiveSummary(brand.id, new Date(desde), new Date(hasta));
    return NextResponse.json({
      desde: new Date(desde).toISOString(),
      hasta: new Date(hasta).toISOString(),
      lives: rows.map((r) => ({
        slug: r.slug, nombre: r.nombre, estado: ESTADO[r.estado] ?? r.estado, url: `${origin}/v/${r.slug}`,
        visitas: r.visitas, pedidos: r.pedidos, ventasCOP: r.ventasCop, upsellPct: r.upsellPct, creado: r.creado,
      })),
    }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "temporal" }, { status: 503 });
  }
}
