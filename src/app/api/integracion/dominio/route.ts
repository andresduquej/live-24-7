// Dominio propio del live (D-59, fases A-014), configurado por la tienda desde su sección «🔴 Live».
//  PUT  { "dominio": "live.mimarca.com" | null }  → lo registra (pendiente_dns) y devuelve los registros DNS a crear.
//  GET                                            → estado; avanza las fases en ese momento:
//       pendiente_dns → (TXT) → pendiente_https → (https://<dominio> llega a Live) → activo.
//       caducado: 7 días sin TXT, hay que registrarlo de nuevo · dominio_en_uso: otra marca ya lo verificó.
// Firma igual que la supresión: X-Fecha (±5 min) y X-Firma = HMAC-SHA256 hex de «<X-Fecha>.<cuerpo>» (PUT) o
// «<X-Fecha>.<ruta con consulta>» (GET, sin método: RESPUESTA-5 §1 retiró A3) con el secreto HMAC de la marca. El PUT es de
// un solo uso.
import { NextResponse } from "next/server";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { fechaOk, getSigned, matchBrand, sigHash, SIGNATURE_WINDOW_MS } from "@/server/tiendaSignature";
import { advanceDomain, clearDomainCache, domainView, newDomainToken, normalizeDomain, PENDING_DAYS } from "@/server/domains";
import type { Store } from "@/server/types";

async function state(store: Store, brandId: string) {
  const d = await store.brandDomain(brandId);
  return domainView(d ? await advanceDomain(store, brandId, d) : null);
}

async function auth(req: Request, store: Store, signed: string) {
  const fecha = req.headers.get("x-fecha");
  if (!fechaOk(fecha)) return null;
  // A14-12: límite por IP (la tienda atiende varias marcas desde la misma) y por marca.
  if (!(await store.allowSubmit("dominio:" + hashIp(clientIp(req)), 120, 60_000))) return "limite" as const;
  const brand = matchBrand(await store.integratedBrands(), req.headers.get("x-firma"), fecha!, signed);
  if (brand && !(await store.allowSubmit("dominio-marca:" + brand.id, 30, 60_000))) return "limite" as const;
  return brand;
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const store = getStore();
  try {
    const brand = await auth(req, store, getSigned(u)); // ruta con consulta, sin método (D-65)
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
    let body: Record<string, unknown> | null = null;
    try {
      body = JSON.parse(raw);
    } catch {}
    if (!body || typeof body !== "object" || Array.isArray(body) || !("dominio" in body)) // A14-10
      return NextResponse.json({ error: "datos", detalle: "cuerpo { \"dominio\": \"live.mimarca.com\" | null }" }, { status: 422 });
    if (body.dominio === null) {
      await store.setBrandDomain(brand.id, null, null);
    } else {
      const domain = normalizeDomain(body.dominio);
      if (!domain) return NextResponse.json({ error: "datos", detalle: "dominio no válido (ej. live.mimarca.com)" }, { status: 422 });
      const cur = await store.brandDomain(brand.id);
      // Otro dominio, o el mismo ya caducado (código nuevo y otros 7 días).
      if (cur?.domain !== domain || (!cur.verifiedAt && Date.now() - Date.parse(cur.setAt) > PENDING_DAYS * 86_400_000)) {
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
