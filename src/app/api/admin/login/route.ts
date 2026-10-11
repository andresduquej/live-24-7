import { allow } from "@/lib/rateLimit";
import { adminConfig, createSession, isHttps, SESSION_COOKIE, SESSION_SECONDS, sameOrigin, verifyPassword } from "@/server/auth";
import { clientIp, hashIp, readBody } from "@/server/store";

function redirect(path: string, cookie?: string) {
  const headers = new Headers({ location: path });
  if (cookie) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

export async function POST(req: Request) {
  const cfg = adminConfig();
  if (!cfg.enabled) return new Response("Panel no configurado", { status: 404 });
  if (!sameOrigin(req)) return new Response("Origen no permitido", { status: 403 });
  // Por IP y además un tope global: rotar IPs no permite fuerza bruta ilimitada (A-001 H-01/H-12).
  if (!allow("login:" + hashIp(clientIp(req)), 10, 15 * 60_000) || !allow("loginall:global", 50, 15 * 60_000)) {
    return redirect("/admin/login?e=limite");
  }

  const raw = await readBody(req, 2_000);
  if (raw === null) return new Response("Solicitud demasiado grande", { status: 413 });
  const password = (new URLSearchParams(raw).get("password") ?? "").slice(0, 200);
  if (!(await verifyPassword(password, cfg.hash))) return redirect("/admin/login?e=1");

  // Secure siempre que la conexión sea HTTPS o estemos en producción (A-001 H-07).
  // Solo se omite en HTTP local explícito (INSECURE_COOKIES=1 y sin HTTPS).
  const secure = isHttps(req) || (process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1");
  const cookie =
    `${SESSION_COOKIE}=${createSession(cfg.secret!)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}` +
    (secure ? "; Secure" : "");
  return redirect("/admin", cookie);
}
