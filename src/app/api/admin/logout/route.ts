import { cookies } from "next/headers";
import { revokeSession, SESSION_COOKIE, sameOrigin } from "@/server/auth";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return new Response("Origen no permitido", { status: 403 });
  revokeSession((await cookies()).get(SESSION_COOKIE)?.value);
  return new Response(null, {
    status: 303,
    headers: { location: "/admin/login", "set-cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` },
  });
}
