import { cookies } from "next/headers";
import { adminConfig, revokeSession, SESSION_COOKIE, sameOrigin, sessionExpiry, sessionHash, sessionRole } from "@/server/auth";
import { getStore } from "@/server/store";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return new Response("Origen no permitido", { status: 403 });
  const cfg = adminConfig();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // Solo sesiones válidas (A-004). En memoria para esta instancia y en la base para todas (P-23).
  if (token && sessionRole(token, cfg.secret, Date.now(), cfg.generation)) { // también la del editor de marca
    revokeSession(token, cfg.secret, cfg.generation);
    let saved = false;
    for (let i = 0; i < 2 && !saved; i++) {
      try {
        await getStore().revokeSessionHash(sessionHash(token), new Date(sessionExpiry(token)));
        saved = true;
      } catch (err) {
        console.error("[admin] no se pudo guardar la revocación:", (err as Error).message);
      }
    }
    // A-007 A7-01: si la base no guardó la revocación, la sesión seguiría viva en otras instancias.
    // Se avisa al operador y se conserva la cookie para que pueda reintentar.
    if (!saved) return new Response(null, { status: 303, headers: { location: "/admin?e=salida" } });
  }
  return new Response(null, {
    status: 303,
    headers: { location: "/admin/login", "set-cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` },
  });
}
