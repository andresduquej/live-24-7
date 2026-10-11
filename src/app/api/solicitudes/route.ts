import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { normalizeOrder, validateOrder } from "@/lib/order";
import { clientIp, getStore, hashIp } from "@/server/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });
  }
  const store = getStore();
  try {
    if (!(await store.allowSubmit(hashIp(clientIp(req)), 5, 10 * 60_000))) {
      return NextResponse.json({ message: "Demasiados intentos. Espera unos minutos." }, { status: 429 });
    }
    const campaign = typeof body.slug === "string" ? await store.getPublishedCampaign(body.slug) : null;
    if (!campaign) return NextResponse.json({ message: "Campaña no encontrada" }, { status: 404 });
    if (!campaign.options.form) return NextResponse.json({ message: "Formulario no disponible" }, { status: 403 });

    const requestId = typeof body.requestId === "string" && UUID.test(body.requestId) ? body.requestId : null;
    if (!requestId) return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });

    // El producto y el precio salen de la campaña, nunca del navegador.
    const order = normalizeOrder({ ...body, producto: campaign.product.name });
    const errors = validateOrder(order);
    if (Object.keys(errors).length) {
      return NextResponse.json({ message: "Revisa los datos", errors }, { status: 422 });
    }
    const { order: saved, created } = await store.createOrder({
      ...order,
      requestId,
      code: "LV-" + randomBytes(4).toString("hex").toUpperCase(),
      campaignId: campaign.id,
      brandId: campaign.brandId,
      priceCop: campaign.product.priceCop,
    });
    return NextResponse.json(
      { code: saved.code, stored: store.kind === "supabase" },
      { status: created ? 201 : 200 },
    );
  } catch (err) {
    console.error("solicitudes:", err instanceof Error ? err.message : "error");
    return NextResponse.json({ message: "No pudimos registrar el pedido. Intenta de nuevo." }, { status: 503 });
  }
}
