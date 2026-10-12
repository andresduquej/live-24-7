// «Reintentar envío» de una supresión que la tienda no recibió (T3): vuelve a la cola con 72 h nuevas.
import { guardMutation } from "@/server/adminGuard";
import { getStore, readBody } from "@/server/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const back = (m: string) => new Response(null, { status: 303, headers: { location: `/admin/supresion?m=${m}` } });

export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const raw = await readBody(req, 500);
  if (raw === null) return new Response("Solicitud demasiado grande", { status: 413 });
  const id = new URLSearchParams(raw).get("id") ?? "";
  if (!UUID.test(id)) return new Response("Datos no válidos", { status: 400 });
  try {
    return back((await getStore().retrySuppression(id)) ? "reintento" : "noreintento");
  } catch {
    return back("base");
  }
}
