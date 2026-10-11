import { allow } from "@/lib/rateLimit";
import { clientIp, getStore, hashIp } from "@/server/store";
import { EVENT_TYPES, type EventType } from "@/server/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ids = new Map<string, { id: string; exp: number }>(); // slug → id, evita consultar la campaña en cada evento

async function campaignId(slug: string): Promise<string | null> {
  const hit = ids.get(slug);
  if (hit && hit.exp > Date.now()) return hit.id;
  const c = await getStore().getPublishedCampaign(slug);
  if (!c) return null;
  if (ids.size > 1000) ids.clear();
  ids.set(slug, { id: c.id, exp: Date.now() + 60_000 });
  return c.id;
}

// Respuesta siempre 204: la medición nunca rompe la experiencia del comprador.
export async function POST(req: Request) {
  const done = new Response(null, { status: 204 });
  try {
    const text = await req.text();
    if (text.length > 1000) return done;
    const b = JSON.parse(text) as Record<string, unknown>;
    const type = b.type as EventType;
    if (!EVENT_TYPES.includes(type)) return done;
    if (typeof b.sessionId !== "string" || !UUID.test(b.sessionId)) return done;
    if (typeof b.slug !== "string" || !/^[a-z0-9-]{3,60}$/.test(b.slug)) return done;
    if (!allow("ev:" + hashIp(clientIp(req)), 300, 10 * 60_000)) return done;
    const id = await campaignId(b.slug);
    if (!id) return done;
    const at = typeof b.at === "number" && Number.isFinite(b.at) && b.at >= 0 ? Math.floor(b.at) : null;
    await getStore().recordEvent({ campaignId: id, sessionId: b.sessionId, type, atSecond: at });
  } catch (err) {
    console.error("eventos:", err instanceof Error ? err.message : "error");
  }
  return done;
}
