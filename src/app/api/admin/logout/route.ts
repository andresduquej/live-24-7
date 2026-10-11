import { cookies } from "next/headers";
import { adminConfig, revokeSession, SESSION_COOKIE, sameOrigin, sessionExpiry, sessionHash, verifySession } from "@/server/auth";
import { getStore } from "@/server/store";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return new Response("Origen no permitido", { status: 403 });
  const cfg = adminConfig();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // Solo sesiones válidas (A-004). En memoria para esta instancia y en la base para todas (P-23).
  if (token && verifySession(token, cfg.secret, Date.now(), cfg.generation)) {
    revokeSession(token, cfg.secret, cfg.generation);
    try {
      await getStore().revokeSessionHash(sessionHash(token), new Date(sessionExpiry(token)));
    } catch (err) {
      console.error("[admin] no se pudo guardar la revocación:", (err as Error).message);
    }
  }
  return new Response(null, {
    status: 303,
    headers: { location: "/admin/login", "set-cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` },
  });
}
