// El visitante acepta que le escriban por WhatsApp (D-52, Ley 1581): se guarda el contacto con el texto exacto
// que vio, se le asigna su enlace personal y se programa el seguimiento.
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { consentHash, newRefCode, verifyChatToken } from "@/server/chatToken";

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    const raw = await readBody(req, 1_000);
    if (raw === null) return NextResponse.json({}, { status: 413 });
    b = JSON.parse(raw);
  } catch {
    return NextResponse.json({}, { status: 400 });
  }
  const t = verifyChatToken(b?.token);
  if (!t) return NextResponse.json({ message: "Vuelve a escribir tu número" }, { status: 410 });
  const store = getStore();
  try {
    // Pocas autorizaciones por IP (A11-01): nadie inscribe en masa números ajenos.
    if (!(await store.allowSubmit("chatok:" + hashIp(clientIp(req)), 3, 60 * 60_000))) return NextResponse.json({ message: "Demasiados intentos" }, { status: 429 });
    const m = await store.getChatMessage(t.id);
    if (!m?.phone) return NextResponse.json({}, { status: 404 });
    const c = await store.campaignSlugById(m.campaignId);
    if (!c || !c.experience.followUp.enabled) return NextResponse.json({}, { status: 404 });
    const fu = c.experience.followUp;
    const consent = fu.consent.replaceAll("{marca}", c.brand); // el texto sale de la campaña, nunca del navegador
    // El texto guardado debe ser el que vio (A11-10); el permiso es de un solo uso.
    if (consentHash(consent) !== t.consent) return NextResponse.json({ message: "Actualizamos el texto; vuelve a escribir tu número" }, { status: 409 });
    const tokenHash = createHash("sha256").update(String(b.token)).digest("hex");
    if (!(await store.useNonce(tokenHash, 31 * 60))) return NextResponse.json({ ok: true, ya: true });
    const at = new Date(Date.now() + fu.delayMinutes * 60_000);
    const ref = await store.chatLeadUpsert(t.id, consent, newRefCode(), m.intent, at);
    return NextResponse.json({ ok: true, ya: ref === null }); // ya: ese número autorizó hace menos de 7 días
  } catch (e) {
    console.error("chat/autorizar:", e instanceof Error ? e.message : "error");
    return NextResponse.json({}, { status: 503 });
  }
}
