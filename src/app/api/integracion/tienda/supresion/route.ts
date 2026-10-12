// Supresión de datos pedida por la tienda (RESPUESTA-TIENDA-v1 A5, Ley 1581): anonimiza los pedidos del titular
// y borra sus contactos «Avísame» en la marca que firma. Firma HMAC + fecha ±5 min + firma de un solo uso.
import { NextResponse } from "next/server";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { fechaOk, matchBrand, sigHash, SIGNATURE_WINDOW_MS } from "@/server/tiendaSignature";
import { InvalidDataError } from "@/server/types";

export async function POST(req: Request) {
  const raw = await readBody(req, 2_000);
  if (raw === null) return NextResponse.json({ error: "demasiado_grande" }, { status: 413 });
  const fecha = req.headers.get("x-fecha");
  const firma = req.headers.get("x-firma");
  if (!fechaOk(fecha)) return NextResponse.json({ error: "firma_invalida" }, { status: 401 });
  const store = getStore();
  try {
    if (!(await store.allowSubmit("supresion:" + hashIp(clientIp(req)), 60, 10 * 60_000))) return NextResponse.json({ error: "limite" }, { status: 429 });
    const brand = matchBrand(await store.integratedBrands(), firma, fecha!, raw);
    if (!brand) return NextResponse.json({ error: "firma_invalida" }, { status: 401 });
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "datos" }, { status: 422 });
    }
    // A17-01: un solo titular por solicitud (pedidoLive o whatsapp) y con un valor válido; si no, 422 y la firma no se gasta.
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "datos" }, { status: 422 });
    const hasCode = body.pedidoLive !== undefined && body.pedidoLive !== null;
    const hasWa = body.whatsapp !== undefined && body.whatsapp !== null;
    if (hasCode === hasWa) return NextResponse.json({ error: "datos", detalle: "un solo titular: pedidoLive o whatsapp" }, { status: 422 });
    // A18-02: solo la forma que Live emite (LV- + 8 hexadecimales); se aceptan minúsculas y espacios alrededor.
    const rawCode = hasCode && typeof body.pedidoLive === "string" ? body.pedidoLive.trim().toUpperCase() : "";
    const code = /^LV-[0-9A-F]{8}$/.test(rawCode) ? rawCode : null;
    const digits = hasWa && typeof body.whatsapp === "string" ? body.whatsapp.replace(/\D/g, "") : "";
    const phone = /^(57)?3\d{9}$/.test(digits) ? digits.slice(-10) : null;
    if (!code && !phone) return NextResponse.json({ error: "datos", detalle: "pedidoLive o whatsapp no válido" }, { status: 422 });
    // Firma de un solo uso y supresión en la misma transacción: si la base falla, la firma no queda gastada (A10-11).
    // 409 = esa firma ya se usó: reenviar con fecha y firma nuevas.
    const n = await store.suppressSigned(sigHash(firma!), Math.ceil((2 * SIGNATURE_WINDOW_MS) / 1000), brand.id, code, phone);
    if (n === null) return NextResponse.json({ error: "firma_repetida" }, { status: 409 });
    return NextResponse.json({ ok: true, registros: n });
  } catch (e) {
    if (e instanceof InvalidDataError) return NextResponse.json({ error: "datos" }, { status: 422 }); // la base también valida (A18-02)
    return NextResponse.json({ error: "temporal" }, { status: 503 });
  }
}
