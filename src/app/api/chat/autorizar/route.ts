// El visitante acepta que le escriban por WhatsApp (D-52, Ley 1581): se guarda el contacto con el texto exacto
// que vio, se le asigna su enlace personal y se programa el seguimiento.
import { NextResponse } from "next/server";
import { getStore, readBody } from "@/server/store";
import { newRefCode, verifyChatToken } from "@/server/chatToken";

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    const raw = await readBody(req, 1_000);
    if (raw === null) return NextResponse.json({}, { status: 413 });
    b = JSON.parse(raw);
  } catch {
    return NextResponse.json({}, { status: 400 });
  }
  const id = verifyChatToken(b?.token);
  if (!id) return NextResponse.json({ message: "Vuelve a escribir tu número" }, { status: 410 });
  const store = getStore();
  try {
    const m = await store.getChatMessage(id);
    if (!m?.phone) return NextResponse.json({}, { status: 404 });
    const c = await store.campaignSlugById(m.campaignId);
    if (!c || !c.experience.followUp.enabled) return NextResponse.json({}, { status: 404 });
    const fu = c.experience.followUp;
    const consent = fu.consent.replaceAll("{marca}", c.brand); // el texto sale de la campaña, nunca del navegador
    const at = new Date(Date.now() + fu.delayMinutes * 60_000);
    await store.chatLeadUpsert(id, consent, newRefCode(), m.intent, at);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("chat/autorizar:", e instanceof Error ? e.message : "error");
    return NextResponse.json({}, { status: 503 });
  }
}
