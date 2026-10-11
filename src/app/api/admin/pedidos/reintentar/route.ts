// «Reintentar» del panel: vuelve a poner en cola el envío a la tienda (contrato §6).
import { guardMutation } from "@/server/adminGuard";
import { getStore, readBody } from "@/server/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const back = (page: number, e?: string) =>
  new Response(null, { status: 303, headers: { location: `/admin?p=${page}${e ? `&e=${e}` : ""}` } });

export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;
  const raw = await readBody(req, 1_000);
  if (raw === null) return new Response("Solicitud demasiado grande", { status: 413 });
  const form = new URLSearchParams(raw);
  const id = form.get("id") ?? "";
  const page = Math.max(1, Math.min(10_000, Number(form.get("p")) || 1));
  if (!UUID.test(id)) return new Response("Datos no válidos", { status: 400 });
  try {
    if (!(await getStore().retryOutbox(id))) return back(page, "reintento");
  } catch {
    return back(page, "reintento");
  }
  return back(page, "encolado");
}
