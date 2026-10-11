// "Avísame del próximo live u ofertas" (D-35): guarda correo y/o WhatsApp con la autorización
// exacta que vio la persona (Ley 1581). El texto de autorización sale de la campaña, no del navegador.
import { NextResponse } from "next/server";
import { validateLead } from "@/lib/lead";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    const raw = await readBody(req, 2_000);
    if (raw === null) return NextResponse.json({ message: "Solicitud demasiado grande" }, { status: 413 });
    body = JSON.parse(raw);
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });
  }
  const requestId = typeof body.requestId === "string" && UUID.test(body.requestId) ? body.requestId : null;
  if (!requestId) return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });
  const store = getStore();
  try {
    // Límite por IP ANTES de tocar la base o validar (A-008 H-01), igual que /api/solicitudes.
    if (!(await store.allowSubmit("lead:" + hashIp(clientIp(req)), 10, 10 * 60_000))) {
      return NextResponse.json({ message: "Demasiados intentos. Espera unos minutos." }, { status: 429 });
    }
    const campaign = typeof body.slug === "string" ? await store.getPublishedCampaign(body.slug.slice(0, 80)) : null;
    if (!campaign || !campaign.experience.end.notify.enabled) return NextResponse.json({ message: "No disponible" }, { status: 404 });
    const notify = campaign.experience.end.notify;
    const { errors, lead } = validateLead(body, notify.ask);
    if (Object.keys(errors).length) return NextResponse.json({ message: "Revisa los datos", errors }, { status: 422 });
    const { created } = await store.createLead({
      requestId, brandId: campaign.brandId, campaignId: campaign.id, ...lead, consentText: notify.consent,
    });
    return NextResponse.json({ ok: true }, { status: created ? 201 : 200 });
  } catch (err) {
    console.error("avisos:", err instanceof Error ? err.message : "error");
    return NextResponse.json({ message: "No pudimos guardar tus datos. Intenta de nuevo." }, { status: 503 });
  }
}
