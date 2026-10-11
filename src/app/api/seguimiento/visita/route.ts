// Visita por un enlace personal del seguimiento (?r=…): se marca en el contacto. Respuesta siempre 204.
import { clientIp, getStore, hashIp, readBody } from "@/server/store";

export async function POST(req: Request) {
  const res = new Response(null, { status: 204 });
  try {
    const raw = await readBody(req, 200);
    const r = raw ? (JSON.parse(raw) as Record<string, unknown>).r : null;
    if (typeof r !== "string" || !/^[a-z0-9]{10}$/.test(r)) return res;
    const store = getStore();
    if (!(await store.allowSubmit("ref:" + hashIp(clientIp(req)), 20, 10 * 60_000))) return res;
    await store.markRefVisit(r);
  } catch {}
  return res;
}
