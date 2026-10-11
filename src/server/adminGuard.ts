// Guardia del panel: sesión válida (y mismo origen si la petición modifica datos).
import { cookies } from "next/headers";
import { adminConfig, sameOrigin, SESSION_COOKIE, verifySession } from "./auth.ts";

export async function isAdmin(): Promise<boolean> {
  const cfg = adminConfig();
  if (!cfg.enabled) return false;
  const jar = await cookies();
  return verifySession(jar.get(SESSION_COOKIE)?.value, cfg.secret, Date.now(), cfg.generation);
}

/** Para rutas API que modifican datos. Devuelve una respuesta de error o null si todo está bien. */
export async function guardMutation(req: Request): Promise<Response | null> {
  if (!adminConfig().enabled) return new Response("Panel no configurado", { status: 404 });
  if (!sameOrigin(req)) return new Response("Origen no permitido", { status: 403 });
  if (!(await isAdmin())) return new Response("No autorizado", { status: 401 });
  return null;
}
