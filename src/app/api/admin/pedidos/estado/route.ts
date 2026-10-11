import { cookies } from "next/headers";
import { adminConfig, sameOrigin, SESSION_COOKIE, verifySession } from "@/server/auth";
import { getStore } from "@/server/store";
import { ORDER_STATUSES, type OrderStatus } from "@/server/types";

const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(req: Request) {
  const cfg = adminConfig();
  if (!cfg.enabled) return new Response("Panel no configurado", { status: 404 });
  if (!sameOrigin(req)) return new Response("Origen no permitido", { status: 403 });
  const jar = await cookies();
  if (!verifySession(jar.get(SESSION_COOKIE)?.value, cfg.secret)) return new Response("No autorizado", { status: 401 });

  const form = await req.formData();
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "") as OrderStatus;
  const page = Math.max(1, Math.min(10_000, Number(form.get("p")) || 1));
  if (!UUID.test(id) || !ORDER_STATUSES.includes(status)) return new Response("Datos no válidos", { status: 400 });

  try {
    await getStore().setOrderStatus(id, status);
  } catch (err) {
    console.error("estado:", err instanceof Error ? err.message : "error");
    return new Response(null, { status: 303, headers: { location: `/admin?p=${page}&e=estado` } });
  }
  return new Response(null, { status: 303, headers: { location: `/admin?p=${page}` } });
}
