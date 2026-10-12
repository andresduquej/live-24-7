// Guardia del panel: sesión válida, no revocada (en memoria y en la base, P-23)
// y mismo origen si la petición modifica datos.
import { cookies } from "next/headers";
import { adminConfig, sameOrigin, SESSION_COOKIE, sessionHash, sessionRole, type SessionRole } from "./auth.ts";
import { getStore } from "./store.ts";

/** Rol de una sesión válida y no revocada. Si la base no responde, se niega (falla cerrado). */
export async function tokenRole(token: string | undefined): Promise<SessionRole | null> {
  const cfg = adminConfig();
  if (!cfg.enabled || !token) return null;
  const role = sessionRole(token, cfg.secret, Date.now(), cfg.generation);
  if (!role) return null;
  try {
    return (await getStore().isSessionHashRevoked(sessionHash(token))) ? null : role;
  } catch (err) {
    console.error("[admin] no se pudo comprobar la revocación de la sesión:", (err as Error).message);
    return null;
  }
}

/** ¿Es el operador? Solo admin: pedidos, chat, contactos, métricas y CSV siguen siendo exclusivos. */
export async function isAdminToken(token: string | undefined): Promise<boolean> {
  return (await tokenRole(token)) === "admin";
}

export async function isAdmin(): Promise<boolean> {
  return isAdminToken((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Acceso al editor de campañas: el operador (todas) o el editor de una marca (solo las suyas, A8). */
export async function campaignAccess(): Promise<SessionRole | null> {
  return tokenRole((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Para la API de campañas: mismo origen y sesión de operador o de editor de marca. */
export async function guardCampaignMutation(req: Request): Promise<{ denied: Response } | { role: SessionRole }> {
  if (!adminConfig().enabled) return { denied: new Response("Panel no configurado", { status: 404 }) };
  if (!sameOrigin(req)) return { denied: new Response("Origen no permitido", { status: 403 }) };
  const role = await campaignAccess();
  return role ? { role } : { denied: new Response("No autorizado", { status: 401 }) };
}

/** Para rutas API que modifican datos. Devuelve una respuesta de error o null si todo está bien. */
export async function guardMutation(req: Request): Promise<Response | null> {
  if (!adminConfig().enabled) return new Response("Panel no configurado", { status: 404 });
  if (!sameOrigin(req)) return new Response("Origen no permitido", { status: 403 });
  if (!(await isAdmin())) return new Response("No autorizado", { status: 401 });
  return null;
}
