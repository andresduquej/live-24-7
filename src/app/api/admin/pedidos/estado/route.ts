import { guardMutation } from "@/server/adminGuard";
import { getStore, readBody } from "@/server/store";
import { ORDER_STATUSES, type OrderStatus } from "@/server/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const back = (page: number, e?: string) =>
  new Response(null, { status: 303, headers: { location: `/admin?p=${page}${e ? `&e=${e}` : ""}` } });

export async function POST(req: Request) {
  const denied = await guardMutation(req);
  if (denied) return denied;

  const raw = await readBody(req, 2_000);
  if (raw === null) return new Response("Solicitud demasiado grande", { status: 413 });
  const form = new URLSearchParams(raw);
  const id = form.get("id") ?? "";
  const status = (form.get("status") ?? "") as OrderStatus;
  const page = Math.max(1, Math.min(10_000, Number(form.get("p")) || 1));
  if (!UUID.test(id) || !ORDER_STATUSES.includes(status)) return new Response("Datos no válidos", { status: 400 });

  try {
    // Pedido inexistente o borrado → error visible, no "guardado" (A-001 H-09).
    // Cada cambio queda en order_status_changes (trigger en la base).
    const o = await getStore().getOrder(id);
    if (o?.storeState) return back(page, "tienda"); // A10-07: el estado de un pedido integrado lo maneja la tienda
    if (!(await getStore().setOrderStatus(id, status))) return back(page, "noexiste");
  } catch (err) {
    console.error("estado:", err instanceof Error ? err.message : "error");
    return back(page, "estado");
  }
  return back(page);
}
