import { allow, unrecord } from "@/lib/rateLimit";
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
  // Solo cuentan los FALLOS (A-003 A3-01). El intento se RESERVA de forma síncrona antes de cualquier
  // await (así las peticiones en paralelo no se saltan el tope, A-004) y se devuelve si la contraseña es correcta.
  // Por IP: corte a los 10 fallos en 15 min. Global: no corta (bloquearía al operador); frena con espera.
  const ipKey = "login:" + hashIp(clientIp(req));
  const WINDOW = 15 * 60_000;
  if (!allow(ipKey, 10, WINDOW)) return redirect("/admin/login?e=limite");
  const globalReserved = allow("loginall:global", 50, WINDOW);
  if (!globalReserved) await new Promise((r) => setTimeout(r, 1500));

  const raw = await readBody(req, 2_000);
  if (raw === null) return new Response("Solicitud demasiado grande", { status: 413 });
  const password = (new URLSearchParams(raw).get("password") ?? "").slice(0, 200);
  if (!(await verifyPassword(password, cfg.hash))) return redirect("/admin/login?e=1");
  unrecord(ipKey);
  if (globalReserved) unrecord("loginall:global");

  // Secure siempre que la conexión sea HTTPS o estemos en producción (A-001 H-07).
  // Solo se omite en HTTP local explícito (INSECURE_COOKIES=1 y sin HTTPS).
  const secure = isHttps(req) || (process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1");
  const cookie =
    `${SESSION_COOKIE}=${createSession(cfg.secret!, cfg.generation)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}` +
    (secure ? "; Secure" : "");
  return redirect("/admin", cookie);
}
