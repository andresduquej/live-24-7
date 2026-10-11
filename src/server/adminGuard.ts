// Guardia del panel: sesión válida, no revocada (en memoria y en la base, P-23)
// y mismo origen si la petición modifica datos.
import { cookies } from "next/headers";
import { adminConfig, sameOrigin, SESSION_COOKIE, sessionHash, verifySession } from "./auth.ts";
import { getStore } from "./store.ts";

/** ¿El token es una sesión válida y no revocada? Si la base no responde, se niega (falla cerrado). */
export async function isAdminToken(token: string | undefined): Promise<boolean> {
  const cfg = adminConfig();
  if (!cfg.enabled || !token) return false;
  if (!verifySession(token, cfg.secret, Date.now(), cfg.generation)) return false;
  try {
    return !(await getStore().isSessionHashRevoked(sessionHash(token)));
  } catch (err) {
    console.error("[admin] no se pudo comprobar la revocación de la sesión:", (err as Error).message);
    return false;
  }
}

export async function isAdmin(): Promise<boolean> {
  return isAdminToken((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Para rutas API que modifican datos. Devuelve una respuesta de error o null si todo está bien. */
export async function guardMutation(req: Request): Promise<Response | null> {
  if (!adminConfig().enabled) return new Response("Panel no configurado", { status: 404 });
  if (!sameOrigin(req)) return new Response("Origen no permitido", { status: 403 });
  if (!(await isAdmin())) return new Response("No autorizado", { status: 401 });
  return null;
}
