import { cookies } from "next/headers";
import { adminConfig, csvCell, SESSION_COOKIE, verifySession } from "@/server/auth";
import { getStore } from "@/server/store";

export const dynamic = "force-dynamic";

const COLUMNS = [
  ["code", "Código"],
  ["createdAt", "Fecha"],
  ["status", "Estado"],
  ["producto", "Producto"],
  ["priceCop", "Precio COP"],
  ["nombres", "Nombres"],
  ["telefono", "Teléfono"],
  ["departamento", "Departamento"],
  ["municipio", "Municipio"],
  ["direccion", "Dirección"],
  ["complemento", "Complemento"],
  ["correo", "Correo"],
] as const;

export async function GET() {
  const cfg = adminConfig();
  if (!cfg.enabled) return new Response("Panel no configurado", { status: 404 });
  const jar = await cookies();
  if (!verifySession(jar.get(SESSION_COOKIE)?.value, cfg.secret)) return new Response("No autorizado", { status: 401 });

  const store = getStore();
  const lines = [COLUMNS.map(([, h]) => csvCell(h)).join(",")];
  const pageSize = 500;
  for (let page = 1; page <= 40; page++) {
    const { items, total } = await store.listOrders(page, pageSize);
    for (const o of items) lines.push(COLUMNS.map(([k]) => csvCell(o[k])).join(","));
    if (page * pageSize >= total || items.length === 0) break;
  }
  const date = new Date().toISOString().slice(0, 10);
  return new Response("\uFEFF" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="pedidos-${date}.csv"`,
      "cache-control": "no-store",
    },
  });
}
