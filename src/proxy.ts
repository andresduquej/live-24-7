// El panel y su API solo existen en el dominio principal (A14-09): en el dominio de una marca (o cualquier otro
// host) /admin y /api/admin responden 404. No consulta la base: el dominio principal sale de la configuración.
import { NextResponse, type NextRequest } from "next/server";
import { isMainHost } from "@/server/domains";

export function proxy(req: NextRequest) {
  if (!isMainHost(req.headers.get("host"))) return new NextResponse("No encontrado", { status: 404 });
  return NextResponse.next();
}

export const config = { matcher: ["/admin", "/admin/:path*", "/api/admin/:path*"] };
