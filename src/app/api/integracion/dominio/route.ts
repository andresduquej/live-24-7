// Dominio propio del live (D-59), configurado por la tienda desde su sección «🔴 Live».
//  PUT  { "dominio": "live.mimarca.com" | null }  → lo registra (sin verificar) y devuelve los registros DNS a crear.
//  GET                                            → estado; si está pendiente, comprueba el DNS en ese momento.
// Firma igual que la supresión: X-Fecha (±5 min) y X-Firma = HMAC-SHA256 hex de «<X-Fecha>.<cuerpo>» (PUT) o
// «<X-Fecha>.<ruta con consulta>» (GET) con el secreto HMAC de la marca. El PUT es de un solo uso.
import { NextResponse } from "next/server";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { fechaOk, matchBrand, sigHash, SIGNATURE_WINDOW_MS } from "@/server/tiendaSignature";
import { clearDomainCache, dnsInstructions, dnsVerified, newDomainToken, normalizeDomain } from "@/server/domains";
import type { Store } from "@/server/types";

async function state(store: Store, brandId: string) {
  let d = await store.brandDomain(brandId);
  if (d && !d.verifiedAt && (await dnsVerified(d.domain, d.token))) {
    await store.markDomainVerified(brandId, d.domain);
    clearDomainCache();
    d = { ...d, verifiedAt: new Date().toISOString() };
  }
  if (!d) return { dominio: null, estado: "sin_dominio", dns: [], url: null };
  return {
    dominio: d.domain,
    estado: d.verifiedAt ? "activo" : "pendiente_dns",
    verificado: d.verifiedAt,
    dns: dnsInstructions(d.domain, d.token),
    url: `https://${d.domain}`,
  };
}

async function auth(req: Request, store: Store, signed: string) {
  const fecha = req.headers.get("x-fecha");
  if (!fechaOk(fecha)) return null;
  if (!(await store.allowSubmit("dominio:" + hashIp(clientIp(req)), 30, 60_000))) return "limite" as const;
  return matchBrand(await store.integratedBrands(), req.headers.get("x-firma"), fecha!, signed);
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const store = getStore();
  try {
    const brand = await auth(req, store, u.pathname + u.search);
    if (brand === "limite") return NextResponse.json({ error: "limite" }, { status: 429 });
    if (!brand) return NextResponse.json({ error: "firma_invalida" }, { status: 401 });
    return NextResponse.json(await state(store, brand.id), { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "temporal" }, { status: 503 });
  }
}

export async function PUT(req: Request) {
  const raw = await readBody(req, 1_000);
  if (raw === null) return NextResponse.json({ error: "demasiado_grande" }, { status: 413 });
  const store = getStore();
  try {
    const brand = await auth(req, store, raw);
    if (brand === "limite") return NextResponse.json({ error: "limite" }, { status: 429 });
    if (!brand) return NextResponse.json({ error: "firma_invalida" }, { status: 401 });
    if (!(await store.useNonce(sigHash(req.headers.get("x-firma")!), Math.ceil((2 * SIGNATURE_WINDOW_MS) / 1000))))
      return NextResponse.json({ error: "firma_repetida" }, { status: 409 });
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "datos" }, { status: 422 });
    }
    if (body.dominio === null) {
      await store.setBrandDomain(brand.id, null, null);
    } else {
      const domain = normalizeDomain(body.dominio);
      if (!domain) return NextResponse.json({ error: "datos", detalle: "dominio no válido (ej. live.mimarca.com)" }, { status: 422 });
      const cur = await store.brandDomain(brand.id);
      if (cur?.domain !== domain) {
        if (!(await store.setBrandDomain(brand.id, domain, newDomainToken())))
          return NextResponse.json({ error: "dominio_en_uso" }, { status: 409 });
      }
    }
    clearDomainCache();
    return NextResponse.json(await state(store, brand.id));
  } catch {
    return NextResponse.json({ error: "temporal" }, { status: 503 });
  }
}
