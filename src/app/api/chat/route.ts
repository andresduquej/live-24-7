// Mensajes del chat del live (D-52): se guardan para el panel, con teléfono/correo e intención detectados.
// Si el visitante dejó su WhatsApp y la campaña tiene seguimiento, se le PIDE autorización (no se usa sin ella).
import { NextResponse } from "next/server";
import { analyzeChat, maskPhone } from "@/lib/chatIntent";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { chatToken } from "@/server/chatToken";
import { botcakeConfig } from "@/server/botcake";

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    const raw = await readBody(req, 1_500);
    if (raw === null) return NextResponse.json({}, { status: 413 });
    b = JSON.parse(raw);
    if (!b || typeof b !== "object") throw new Error();
  } catch {
    return NextResponse.json({}, { status: 400 });
  }
  const text = typeof b.text === "string" ? Array.from(b.text.replace(CONTROL, " ").trim()).slice(0, 200).join("").trim() : "";
  const name = typeof b.name === "string" ? Array.from(b.name.replace(CONTROL, " ").trim()).slice(0, 40).join("").trim() : "";
  if (!text || !name || typeof b.slug !== "string" || !/^[a-z0-9-]{3,60}$/.test(b.slug)) return NextResponse.json({}, { status: 422 });
  const store = getStore();
  try {
    if (!(await store.allowSubmit("chat:" + hashIp(clientIp(req)), 30, 10 * 60_000))) return NextResponse.json({}, { status: 429 });
    const c = await store.getPublishedCampaign(b.slug);
    if (!c || !c.experience.chat.enabled) return NextResponse.json({}, { status: 404 });
    const { phone, email, intent } = analyzeChat(text);
    const at = Number(b.atSecond);
    const id = await store.createChatMessage({
      campaignId: c.id, brandId: c.brandId, sessionHash: null, viewerName: name, body: text, phone, email, intent,
      atSecond: Number.isInteger(at) && at >= 0 && at <= 86400 ? at : null,
    });
    const fu = c.experience.followUp;
    // Solo se ofrece si de verdad se le puede escribir: Botcake conectado y flujo configurado (A11-14).
    const canSend = fu.enabled && botcakeConfig(c.storeKey) && (fu.flowId || Object.values(fu.flows).some(Boolean));
    if (phone && canSend) {
      const consent = fu.consent.replaceAll("{marca}", c.brand);
      return NextResponse.json({
        ask: {
          token: chatToken(id, consent),
          text: fu.ask.replaceAll("{telefono}", maskPhone(phone)).replaceAll("{marca}", c.brand),
          consent,
          policyUrl: c.experience.form.policyUrl || null,
        },
      });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("chat:", e instanceof Error ? e.message : "error");
    return NextResponse.json({}, { status: 503 });
  }
}
