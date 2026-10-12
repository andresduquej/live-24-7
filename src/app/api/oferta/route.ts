// Inicio de la oferta con cuenta regresiva para un visitante (D-60, modo «precio»).
// A15-01: el permiso va ligado a la cookie HttpOnly del visitante (`lv_o`); se crea si falta y se renueva.
import { NextResponse } from "next/server";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { flashToken, newVisitorId, readVisitor, visitorCookie } from "@/server/flashToken";
import { isHttps } from "@/server/auth";

export async function POST(req: Request) {
  const raw = await readBody(req, 300);
  if (raw === null) return NextResponse.json({ message: "Solicitud demasiado grande" }, { status: 413 });
  let slug = "";
  try {
    slug = String(JSON.parse(raw).slug ?? "").slice(0, 80);
  } catch {
    return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });
  }
  const store = getStore();
  try {
    if (!(await store.allowSubmit("oferta:" + hashIp(clientIp(req)), 120, 10 * 60_000))) return NextResponse.json({ message: "Demasiados intentos" }, { status: 429 });
    const c = await store.getPublishedCampaign(slug);
    const f = c?.experience.flash;
    if (!c || !f?.enabled || f.mode !== "precio") return NextResponse.json({ message: "Sin oferta" }, { status: 404 });
    // La cuenta empieza en el segundo configurado del video (el live no se puede pausar, D-51).
    const endsAt = Date.now() + (f.startAt + f.minutes * 60) * 1000;
    const visitor = readVisitor(req.headers.get("cookie")) ?? newVisitorId();
    const res = NextResponse.json({ token: flashToken(c.id, endsAt, visitor), endsAt }, { headers: { "cache-control": "no-store" } });
    // Secure en HTTPS o con origen https configurado; en http local no (como lv_s, A-006 A6-06).
    res.headers.append("set-cookie", visitorCookie(visitor, isHttps(req) || (process.env.APP_ORIGIN ?? "").startsWith("https://")));
    return res;
  } catch {
    return NextResponse.json({ message: "Intenta de nuevo" }, { status: 503 });
  }
}
