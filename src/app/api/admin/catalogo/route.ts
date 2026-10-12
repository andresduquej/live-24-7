// Catálogo de la tienda para el editor (N2 ampliado): el operador o el editor de ESA marca.
//   GET /api/admin/catalogo?marca=<brandId>  →  { productos: [{ ...CatalogProduct, importado: Imported }] }
import { NextResponse } from "next/server";
import { campaignAccess } from "@/server/adminGuard";
import { adminConfig } from "@/server/auth";
import { getStore } from "@/server/store";
import { getCatalog, tiendaConfig } from "@/server/tienda";
import { importProduct } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!adminConfig().enabled) return new Response("Panel no configurado", { status: 404 });
  const role = await campaignAccess();
  if (!role) return NextResponse.json({ message: "No autorizado" }, { status: 401 });
  const brandId = new URL(req.url).searchParams.get("marca") ?? "";
  if (role !== "admin" && role.brandId !== brandId) return NextResponse.json({ message: "No autorizado" }, { status: 403 });
  try {
    const b = await getStore().brandInfo(brandId);
    const cfg = b ? tiendaConfig(b.storeKey) : null;
    if (!cfg) return NextResponse.json({ message: "Esta marca no está conectada a la tienda" }, { status: 404 });
    const list = await getCatalog(cfg);
    if (!list) return NextResponse.json({ message: "La tienda no respondió. Intenta de nuevo en un momento." }, { status: 503 });
    return NextResponse.json({ productos: list.map((p) => ({ ...p, importado: importProduct(p) })) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "Intenta de nuevo" }, { status: 503 });
  }
}
