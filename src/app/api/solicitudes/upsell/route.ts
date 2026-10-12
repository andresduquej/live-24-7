// Upsell de 1 clic (D-44): el comprador que acaba de pedir acepta o rechaza el producto adicional.
// Precio y producto salen de la campaña; el permiso (token firmado) solo lo tiene su navegador.
import { NextResponse, after } from "next/server";
import { clientIp, getStore, readBody } from "@/server/store";
import { dispatchPurchase, pixelCookies, upsellWindow } from "@/server/conversions";
import { verifyUpsellToken } from "@/server/upsellToken";
import { publicOrigin } from "@/server/domains";

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    const raw = await readBody(req, 1_000);
    if (raw === null) return NextResponse.json({ message: "Solicitud demasiado grande" }, { status: 413 });
    body = JSON.parse(raw);
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });
  }
  const orderId = verifyUpsellToken(body.token);
  if (!orderId) return NextResponse.json({ message: "La oferta ya no está disponible" }, { status: 410 });
  const store = getStore();
  try {
    const campaign = typeof body.slug === "string" ? await store.getPublishedCampaign(body.slug.slice(0, 80)) : null;
    const order = await store.getOrder(orderId);
    if (!campaign || !order || order.campaignId !== campaign.id) return NextResponse.json({ message: "No disponible" }, { status: 404 });
    const up = campaign.experience.form.upsell;
    const ctx = {
      url: `${await publicOrigin(store, campaign.brandId)}/v/${campaign.slug}`, ip: clientIp(req),
      userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300), cookies: pixelCookies(req.headers.get("cookie")),
    };
    let total = order.totalCop;
    let added: { name: string; cop: number } | null = order.upsellCop ? { name: order.upsellName ?? "", cop: order.upsellCop } : null;
    if (body.accept !== true) await store.declineUpsell(orderId); // la decisión es una sola (A12-02)
    if (body.accept === true) {
      if (!up.enabled) return NextResponse.json({ message: "La oferta ya no está disponible" }, { status: 410 });
      // El comprador confirma el precio que vio; si cambió, no se cobra otro.
      if (body.expectedCop !== undefined && Number(body.expectedCop) !== up.offerCop)
        return NextResponse.json({ message: "La oferta cambió. Tu pedido quedó como estaba." }, { status: 409 });
      const t = await store.addUpsell(orderId, up.productName, up.offerCop, upsellWindow(up.timerMinutes));
      if (t === null && !added) return NextResponse.json({ message: "La oferta ya no está disponible" }, { status: 410 });
      if (t !== null) {
        total = t;
        added = { name: up.productName, cop: up.offerCop };
      }
    }
    after(() => dispatchPurchase(store, orderId, campaign.experience.pixels, ctx));
    // El comprador ya decidió: el pedido completo sale hacia la tienda sin esperar el fin de la ventana.
    if (order.storeState === "pendiente_envio") await store.releaseOutbox(orderId).catch(() => {});
    return NextResponse.json({ totalCop: total, upsell: added });
  } catch (err) {
    console.error("upsell:", err instanceof Error ? err.message : "error");
    return NextResponse.json({ message: "No pudimos actualizar tu pedido. Tu pedido original está confirmado." }, { status: 503 });
  }
}
