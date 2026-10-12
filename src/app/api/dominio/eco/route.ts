// Eco para la activación del dominio propio (A14-03): Live se pide a sí mismo https://<dominio>/api/dominio/eco;
// si responde con su propio host, el CNAME y el certificado ya funcionan. No revela nada más.
import { NextResponse } from "next/server";
import { hostOf } from "@/server/domains";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return NextResponse.json({ app: "live247", host: hostOf(req.headers.get("host")) }, { headers: { "cache-control": "no-store" } });
}
