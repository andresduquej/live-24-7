import { allow } from "@/lib/rateLimit";
import { adminConfig, createSession, SESSION_COOKIE, sameOrigin, verifyPassword } from "@/server/auth";
import { clientIp, hashIp } from "@/server/store";

function redirect(path: string, cookie?: string) {
  const headers = new Headers({ location: path });
  if (cookie) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

export async function POST(req: Request) {
  const cfg = adminConfig();
  if (!cfg.enabled) return new Response("Panel no configurado", { status: 404 });
  if (!sameOrigin(req)) return new Response("Origen no permitido", { status: 403 });
  if (!allow("login:" + hashIp(clientIp(req)), 10, 15 * 60_000)) return redirect("/admin/login?e=limite");

  const form = await req.formData();
  const password = String(form.get("password") ?? "").slice(0, 200);
  if (!verifyPassword(password, cfg.hash)) return redirect("/admin/login?e=1");

  const secure = process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1" ? "; Secure" : "";
  const cookie = `${SESSION_COOKIE}=${createSession(cfg.secret!)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${secure}`;
  return redirect("/admin", cookie);
}
