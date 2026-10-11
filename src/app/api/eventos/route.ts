import { cookies } from "next/headers";
import { allow } from "@/lib/rateLimit";
import { isHttps } from "@/server/auth";
import { EVENT_COOKIE, EVENT_SESSION_SECONDS, issueEventSession, readEventSession } from "@/server/eventSession";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { EVENT_TYPES, type EventType } from "@/server/types";

const ids = new Map<string, { id: string | null; exp: number }>(); // slug → id (o "no publicada"), 30 s

async function campaignId(slug: string): Promise<string | null> {
  const hit = ids.get(slug);
  if (hit && hit.exp > Date.now()) return hit.id;
  const c = await getStore().getPublishedCampaign(slug);
  if (ids.size > 1000) ids.delete(ids.keys().next().value as string);
  ids.set(slug, { id: c?.id ?? null, exp: Date.now() + 30_000 });
  return c?.id ?? null;
}

// Respuesta siempre 204: la medición nunca rompe la experiencia del comprador.
// Sesión: la emite el servidor con el primer 'view' (cookie firmada). Sin sesión válida,
// los demás eventos se descartan (A-005 M-01). Sesiones nuevas por IP: 60 cada 10 min (CGNAT móvil).
export async function POST(req: Request) {
  const res = new Response(null, { status: 204 });
  try {
    const text = await readBody(req, 1_000);
    if (!text) return res;
    const b = JSON.parse(text) as Record<string, unknown>;
    const type = b.type as EventType;
    if (!EVENT_TYPES.includes(type)) return res;
    if (typeof b.slug !== "string" || !/^[a-z0-9-]{3,60}$/.test(b.slug)) return res;
    const ip = hashIp(clientIp(req));
    if (!allow("ev:" + ip, 300, 10 * 60_000)) return res;

    // Primero la campaña: un slug inventado no gasta el cupo de sesiones (A-006 A6-05).
    const id = await campaignId(b.slug);
    if (!id) return res;

    let sessionId = readEventSession((await cookies()).get(EVENT_COOKIE)?.value);
    if (!sessionId) {
      if (type !== "view" || !allow("evsess:" + ip, 60, 10 * 60_000)) return res;
      const s = issueEventSession();
      sessionId = s.id;
      // Secure en HTTPS o con origen https configurado; en http local no (A-006 A6-06).
      const secure = isHttps(req) || (process.env.APP_ORIGIN ?? "").startsWith("https://");
      res.headers.append(
        "set-cookie",
        `${EVENT_COOKIE}=${s.token}; Path=/api/eventos; HttpOnly; SameSite=Lax; Max-Age=${EVENT_SESSION_SECONDS}` + (secure ? "; Secure" : ""),
      );
    }

    const at = typeof b.at === "number" && Number.isFinite(b.at) && b.at >= 0 ? Math.min(Math.floor(b.at), 86_400) : null;
    // 'watch' = segundos vistos desde el último envío: 1–60, si no, se descarta.
    if (type === "watch" && (at === null || at < 1 || at > 60)) return res;
    await getStore().recordEvent({ campaignId: id, sessionId, type, atSecond: at });
  } catch (err) {
    console.error("eventos:", err instanceof Error ? err.message : "error");
  }
  return res;
}
