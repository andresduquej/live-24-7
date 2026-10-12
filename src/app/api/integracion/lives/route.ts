// Resumen de los lives de una marca para la sección «🔴 Live» del panel de la tienda (LIVE-EN-PANEL-TIENDA.md).
// Forma acordada en RESPUESTA-4 §3 (A1/A2): sin dinero (lo calcula la tienda), visitas reales y pedidos que se
// quedaron en Live. Firma: X-Fecha (±5 min) y X-Firma = HMAC-SHA256 hex de «<X-Fecha>.<ruta con consulta>» (sin método,
// RESPUESTA-5 §1, D-65) con TIENDA_HMAC_<CLAVE>. Solo lectura y sin datos de compradores: no se exige firma de un solo uso.
// `pedidos` y `creado` siguen saliendo (forma v1) porque el lector de la tienda se hizo con ella (RESPUESTA-5 §1); el
// dinero no (decisión 1 de Andrés).
import { NextResponse } from "next/server";
import { clientIp, getStore, hashIp } from "@/server/store";
import { fechaOk, getSigned, matchBrand } from "@/server/tiendaSignature";
import { publicOrigin } from "@/server/domains";

const ESTADO: Record<string, string> = { published: "publicado", draft: "borrador", paused: "pausado" };
const MAX_DAYS = 92;
const DAY = 86_400_000;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const fecha = req.headers.get("x-fecha");
  if (!fechaOk(fecha)) return NextResponse.json({ error: "firma_invalida" }, { status: 401 });
  const store = getStore();
  try {
    if (!(await store.allowSubmit("lives:" + hashIp(clientIp(req)), 60, 60_000))) return NextResponse.json({ error: "limite" }, { status: 429 });
    const brand = matchBrand(await store.integratedBrands(), req.headers.get("x-firma"), fecha!, getSigned(u));
    if (!brand) return NextResponse.json({ error: "firma_invalida" }, { status: 401 });
    // Fechas AAAA-MM-DD en hora de Colombia (UTC−5), «hasta» incluido (A13-05). Solo dígitos y guiones: la ruta firmada
    // no cambia al re-codificarse (A13-04). Cualquier otro parámetro o formato → 422.
    for (const k of u.searchParams.keys()) if (k !== "desde" && k !== "hasta") return NextResponse.json({ error: "datos", detalle: `parámetro desconocido: ${k}` }, { status: 422 });
    const day = (v: string | null, plus: number) => {
      if (v === null) return undefined;
      const t = /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00-05:00`) : NaN;
      return Number.isFinite(t) && new Date(t + 5 * 3600_000).toISOString().slice(0, 10) === v ? t + plus : null;
    };
    const h = day(u.searchParams.get("hasta"), DAY), d0 = day(u.searchParams.get("desde"), 0);
    if (h === null || d0 === null) return NextResponse.json({ error: "datos", detalle: "fechas AAAA-MM-DD" }, { status: 422 });
    const hasta = h ?? Date.now();
    const desde = d0 ?? hasta - 30 * DAY;
    if (desde >= hasta || hasta - desde > MAX_DAYS * DAY) return NextResponse.json({ error: "datos", detalle: `periodo de 1 a ${MAX_DAYS} días` }, { status: 422 });
    const origin = (await publicOrigin(store, brand.id)) || u.origin;
    const panel = (process.env.APP_ORIGIN || u.origin).replace(/\/$/, "");
    const [rows, v1] = await Promise.all([
      store.brandLiveSummaryV2(brand.id, new Date(desde), new Date(hasta)),
      store.brandLiveSummary(brand.id, new Date(desde), new Date(hasta)),
    ]);
    const old = new Map(v1.map((r) => [r.slug, r]));
    return NextResponse.json({
      generado: new Date().toISOString(),
      desde: new Date(desde).toISOString(),
      hasta: new Date(hasta).toISOString(),
      lives: rows.map((r) => ({
        slug: r.slug, campanaId: r.campanaId, nombre: r.nombre, estado: ESTADO[r.estado] ?? r.estado,
        url: `${origin}/v/${r.slug}`, editorUrl: `${panel}/admin/campanas/${r.campanaId}`,
        visitas: r.visitas, pedidos: old.get(r.slug)?.pedidos ?? 0, creado: old.get(r.slug)?.creado ?? null,
        pedidosEnLive: { porRevisar: r.porRevisar, rechazadosTienda: r.rechazadosTienda, sinEnviar: r.sinEnviar },
        actualizado: r.actualizado,
      })),
    }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "temporal" }, { status: 503 });
  }
}
