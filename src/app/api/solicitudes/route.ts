import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getCampaign } from "@/lib/campaigns";
import { normalizeOrder, validateOrder } from "@/lib/order";

// PROTOTIPO: valida y devuelve un código, pero todavía NO guarda el pedido.
// La persistencia (Supabase) y el límite de envíos llegan en la siguiente etapa.
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });
  }
  const campaign = typeof body.slug === "string" ? getCampaign(body.slug) : undefined;
  if (!campaign) return NextResponse.json({ message: "Campaña no encontrada" }, { status: 404 });

  const order = normalizeOrder({ ...body, producto: campaign.product.name });
  const errors = validateOrder(order);
  if (Object.keys(errors).length) {
    return NextResponse.json({ message: "Revisa los datos", errors }, { status: 422 });
  }
  const code = "LV-" + randomBytes(4).toString("hex").toUpperCase();
  return NextResponse.json({ code, stored: false }, { status: 201 });
}
