import { NextResponse, after } from "next/server";
import { dispatchPurchase, pixelCookies, upsellWindow } from "@/server/conversions";
import { upsellToken } from "@/server/upsellToken";
import { daneCode, tiendaConfig } from "@/server/tienda";
import { storeCoverageFor, storePolicyFor } from "@/server/storePolicy";
import { createHash, randomBytes } from "node:crypto";
import { normalizeOrder, validateOrder } from "@/lib/order";
import { flashExtraCop, legalText, textHash } from "@/lib/experience";
import { flashActive, readVisitor } from "@/server/flashToken";
import { afterFlash, quote, validateItems, withExtras } from "@/lib/pricing";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { CodeConflictError } from "@/server/supabaseStore";
import { publicOrigin } from "@/server/domains";

// Solo UUID v4: la tienda rechaza otras versiones como Idempotency-Key (RESPUESTA-2 §1, A10-19).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const newCode = () => "LV-" + randomBytes(4).toString("hex").toUpperCase();

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    const raw = await readBody(req, 4_000);
    if (raw === null) return NextResponse.json({ message: "Solicitud demasiado grande" }, { status: 413 });
    body = JSON.parse(raw);
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });
  }
  const store = getStore();
  try {
    if (!(await store.allowSubmit(hashIp(clientIp(req)), 10, 10 * 60_000))) {
      return NextResponse.json({ message: "Demasiados intentos. Espera unos minutos." }, { status: 429 });
    }
    const campaign = typeof body.slug === "string" ? await store.getPublishedCampaign(body.slug) : null;
    if (!campaign) return NextResponse.json({ message: "Campaña no encontrada" }, { status: 404 });
    if (!campaign.options.form) return NextResponse.json({ message: "Formulario no disponible" }, { status: 403 });

    const requestId = typeof body.requestId === "string" && UUID.test(body.requestId) ? body.requestId : null;
    if (!requestId) return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });

    // El producto y el precio salen de la campaña, nunca del navegador.
    const order = normalizeOrder({ ...body, producto: campaign.product.name });
    const errors = validateOrder(order, await storeCoverageFor(campaign)); // + zonas sin envío de la tienda (N1)
    if (Object.keys(errors).length) {
      return NextResponse.json({ message: "Revisa los datos", errors }, { status: 422 });
    }
    // Paquete y variantes: el precio lo calcula el servidor con la configuración del producto.
    const p = campaign.product;
    const q0 = quote(p.options, p.priceCop, Number(body.qty ?? 1));
    if (!q0) return NextResponse.json({ message: "Ese paquete ya no está disponible.", stale: true }, { status: 409 });
    const { items, error } = validateItems(p.options, q0.qty, body.items);
    if (error) return NextResponse.json({ message: error, errors: { items: error } }, { status: 422 });
    // Oferta con cuenta regresiva vencida (D-60): sin permiso válido del visitante, cada unidad pasa al precio de después.
    // A15-01: el permiso solo vale con la cookie del visitante que lo pidió.
    const fxMax = flashExtraCop(campaign.experience.flash, p.priceCop);
    const fx = fxMax > 0 && !flashActive(body.flashToken, campaign.id, readVisitor(req.headers.get("cookie"))) ? fxMax : 0;
    const q = withExtras(afterFlash(q0, fx), p.options, items); // recargos por talla (D-45)
    // Reintento de una solicitud ya registrada (A13-01/02/09): ANTES de las comprobaciones de cambios, para que un
    // reintento legítimo por red no termine en un pedido duplicado. Igual → el pedido guardado; distinto → 409.
    const prevOrder = await store.findOrderByRequest(requestId);
    const key = (x: { size: string; color: string }[] = []) => x.map((i) => `${i.size}|${i.color}`).join(",");
    const sameAs = (prev: NonNullable<typeof prevOrder>) =>
        prev.campaignId === campaign.id && prev.quantity === q.qty && prev.totalCop - (prev.upsellCop ?? 0) === q.totalCop &&
        key(prev.items) === key(items) && prev.nombres === order.nombres && prev.telefono === order.telefono &&
        prev.departamento === order.departamento && prev.municipio === order.municipio && prev.direccion === order.direccion &&
        (prev.complemento ?? "") === (order.complemento ?? "") && (prev.correo ?? "") === (order.correo ?? "");
    const DIFFERENT = { message: "Ya registramos un pedido distinto desde esta pantalla. Revisa los datos y confirma de nuevo.", replay: true };
    const prev = prevOrder;
    if (prev) {
      if (!sameAs(prev))
        return NextResponse.json(DIFFERENT, { status: 409 });
      return NextResponse.json({ code: prev.code, stored: store.kind === "supabase", quote: { ...q, qty: prev.quantity, totalCop: prev.totalCop - (prev.upsellCop ?? 0) } }, { status: 200 });
    }
    // El comprador confirma un total: si la oferta cambió mientras llenaba el formulario, no se cobra
    // otro precio en silencio (A-009 R3-02).
    if (body.expectedTotalCop !== undefined && Number(body.expectedTotalCop) !== q.totalCop) {
      return NextResponse.json(
        { message: `El precio cambió: ahora es $ ${q.totalCop.toLocaleString("es-CO")}. Revisa y confirma de nuevo.`, stale: true, totalCop: q.totalCop },
        { status: 409 },
      );
    }
    // Autorización de datos obligatoria (Ley 1581). El texto sale de la campaña, nunca del navegador.
    if (body.consent !== true) {
      return NextResponse.json({ message: "Debes autorizar el tratamiento de tus datos", errors: { consent: "Debes autorizar el tratamiento de tus datos" } }, { status: 422 });
    }
    // Marca integrada: el texto es la política vigente de la tienda (B1); si no, el de la campaña.
    const policy = await storePolicyFor(campaign);
    // Marca integrada con la tienda: sin su política no se toma el pedido (A10-08), y el texto aceptado debe ser
    // el vigente (si cambió mientras llenaba el formulario, se le muestra el nuevo).
    if (tiendaConfig(campaign.storeKey) && !policy)
      return NextResponse.json({ message: "No pudimos cargar la autorización de datos. Intenta de nuevo en un momento." }, { status: 503 });
    if (policy && body.policyVersion !== policy.version)
      return NextResponse.json({ message: "Actualizamos la autorización de datos. Revísala y confirma de nuevo.", stale: true }, { status: 409 });
    const shown = campaign.experience.form.consent.replaceAll("{marca}", campaign.brand);
    // A12-05: el texto de la campaña que se guarda debe ser el que vio (si el operador lo cambió, se le muestra el nuevo).
    if (!policy && typeof body.consentHash === "string" && body.consentHash !== textHash(shown))
      return NextResponse.json({ message: "Actualizamos la autorización de datos. Revísala y confirma de nuevo.", stale: true }, { status: 409 });
    const consentText = policy ? policy.texto : legalText(shown);
    if (!consentText) {
      console.error(`solicitudes: texto de autorización inválido en la campaña ${campaign.slug}`);
      return NextResponse.json({ message: "No pudimos registrar el pedido. Intenta de nuevo en un momento." }, { status: 503 });
    }
    const consent = {
      text: consentText,
      version: createHash("sha256").update(consentText).digest("hex").slice(0, 12),
      at: new Date().toISOString(),
    };
    const base = {
      ...order, requestId, campaignId: campaign.id, brandId: campaign.brandId,
      priceCop: p.priceCop + fx, quantity: q.qty, items, discountCop: q.discountCop, extrasCop: q.extrasCop ?? 0, totalCop: q.totalCop, consent,
      daneCode: daneCode(order.departamento, order.municipio),
      refCode: typeof body.ref === "string" && /^[a-z0-9]{10}$/.test(body.ref) && (await store.refBelongs(body.ref, campaign.brandId).catch(() => false)) ? body.ref : null,
      // Marca integrada: el pedido se encola para la tienda en la misma transacción; con upsell, al cerrarse su ventana.
      // A10-13: se decide con el dato de la base (store_key), no con el entorno: si falta el token, el pedido igual
      // se encola y el panel muestra «revisar configuración».
      upsellUntil: campaign.experience.form.upsell.enabled ? new Date(Date.now() + upsellWindow(campaign.experience.form.upsell.timerMinutes) * 1000).toISOString() : null,
      ...(campaign.storeKey
        ? {
            storeState: "pendiente_envio" as const,
            consentStoreVersion: policy?.version ?? null,
            storeSendAfter: campaign.experience.form.upsell.enabled
              ? new Date(Date.now() + (upsellWindow(campaign.experience.form.upsell.timerMinutes) + 5) * 1000).toISOString()
              : null,
          }
        : {}),
    };
    // Si el código aleatorio choca con uno existente, se genera otro (A-001 H-17).
    for (let attempt = 0; ; attempt++) {
      try {
        const { order: saved, created } = await store.createOrder({ ...base, code: newCode() });
        // Carrera entre dos envíos simultáneos de la misma solicitud: el segundo recibe el pedido del primero solo si
        // es el mismo pedido (A14-06); si no, 409.
        if (!created && !sameAs(saved)) return NextResponse.json(DIFFERENT, { status: 409 });
        // Conversión de compra por servidor, DESPUÉS de responder y una sola vez, con el total final:
        // sin upsell se envía ya; con upsell, al aceptarlo/rechazarlo o al vencer su ventana (D-44).
        const up = campaign.experience.form.upsell;
        let upsell: { token: string; seconds: number } | undefined;
        if (created) {
          const ctx = {
            url: `${await publicOrigin(store, campaign.brandId)}/v/${campaign.slug}`, ip: clientIp(req),
            userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300), cookies: pixelCookies(req.headers.get("cookie")),
          };
          const px = campaign.experience.pixels;
          if (up.enabled) {
            const seconds = upsellWindow(up.timerMinutes);
            upsell = { token: upsellToken(saved.id), seconds };
            after(async () => {
              await new Promise((r) => setTimeout(r, (seconds + 5) * 1000));
              await dispatchPurchase(store, saved.id, px, ctx);
            });
          } else {
            after(() => dispatchPurchase(store, saved.id, px, ctx));
          }
        }
        return NextResponse.json(
          { code: saved.code, stored: store.kind === "supabase", quote: { ...q, qty: saved.quantity, totalCop: saved.totalCop - (saved.upsellCop ?? 0) }, upsell },
          { status: created ? 201 : 200 },
        );
      } catch (err) {
        if (err instanceof CodeConflictError && attempt < 3) continue;
        throw err;
      }
    }
  } catch (err) {
    console.error("solicitudes:", err instanceof Error ? err.message : "error");
    return NextResponse.json({ message: "No pudimos registrar el pedido. Intenta de nuevo." }, { status: 503 });
  }
}
