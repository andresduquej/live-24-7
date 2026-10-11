// Supresión de datos pedida por la tienda (RESPUESTA-TIENDA-v1 A5, Ley 1581): anonimiza los pedidos del titular
// y borra sus contactos «Avísame» en la marca que firma. Firma HMAC + fecha ±5 min + firma de un solo uso.
import { NextResponse } from "next/server";
import { getStore, readBody } from "@/server/store";
import { fechaOk, matchBrand, sigHash, SIGNATURE_WINDOW_MS } from "@/server/tiendaSignature";

export async function POST(req: Request) {
  const raw = await readBody(req, 2_000);
  if (raw === null) return NextResponse.json({ error: "demasiado_grande" }, { status: 413 });
  const fecha = req.headers.get("x-fecha");
  const firma = req.headers.get("x-firma");
  if (!fechaOk(fecha)) return NextResponse.json({ error: "firma_invalida" }, { status: 401 });
  const store = getStore();
  try {
    const brand = matchBrand(await store.integratedBrands(), firma, fecha!, raw);
    if (!brand) return NextResponse.json({ error: "firma_invalida" }, { status: 401 });
    if (!(await store.useNonce(sigHash(firma!), Math.ceil((2 * SIGNATURE_WINDOW_MS) / 1000))))
      return NextResponse.json({ error: "firma_repetida" }, { status: 409 });
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "datos" }, { status: 422 });
    }
    const code = typeof body.pedidoLive === "string" && /^LV-[A-Z0-9]{4,16}$/.test(body.pedidoLive) ? body.pedidoLive : null;
    const wa = typeof body.whatsapp === "string" ? body.whatsapp.replace(/\D/g, "").slice(-10) : "";
    const phone = /^3\d{9}$/.test(wa) ? wa : null;
    if (!code && !phone) return NextResponse.json({ error: "datos", detalle: "falta pedidoLive o whatsapp" }, { status: 422 });
    const n = await store.suppressSubject(brand.id, code, phone);
    return NextResponse.json({ ok: true, registros: n });
  } catch {
    return NextResponse.json({ error: "temporal" }, { status: 503 });
  }
}
