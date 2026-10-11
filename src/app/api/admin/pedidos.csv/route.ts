import { adminConfig, csvCell } from "@/server/auth";
import { isAdmin } from "@/server/adminGuard";
import { getStore } from "@/server/store";
import { itemsText } from "@/lib/pricing";

export const dynamic = "force-dynamic";

const COLUMNS = [
  ["code", "Código"],
  ["createdAt", "Fecha"],
  ["status", "Estado"],
  ["producto", "Producto"],
  ["priceCop", "Precio unitario COP"],
  ["quantity", "Cantidad"],
  ["itemsText", "Tallas / colores"],
  ["discountCop", "Descuento COP"],
  ["totalCop", "Total COP"],
  ["nombres", "Nombres"],
  ["telefono", "Teléfono"],
  ["departamento", "Departamento"],
  ["municipio", "Municipio"],
  ["direccion", "Dirección"],
  ["complemento", "Complemento"],
  ["correo", "Correo"],
] as const;

const PAGE = 500;
const MAX_PAGES = 40; // 20.000 filas

export async function GET() {
  const cfg = adminConfig();
  if (!cfg.enabled) return new Response("Panel no configurado", { status: 404 });
  if (!(await isAdmin())) return new Response("No autorizado", { status: 401 });

  const store = getStore();
  const lines = [COLUMNS.map(([, h]) => csvCell(h)).join(",")];
  let total = 0;
  let exported = 0;
  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await store.listOrders(page, PAGE); // orden estable: created_at desc, id desc
      total = res.total;
      for (const o of res.items) {
        const row = { ...o, itemsText: itemsText(o.items).replace(/\n/g, " | ") };
        lines.push(COLUMNS.map(([k]) => csvCell(row[k])).join(","));
      }
      exported += res.items.length;
      if (page * PAGE >= res.total || res.items.length === 0) break;
    }
  } catch (err) {
    console.error("csv:", err instanceof Error ? err.message : "error");
    return new Response("No se pudo generar el CSV. Intenta de nuevo.", { status: 503 });
  }
  // Aviso explícito si se trunca (A-001 H-10).
  if (exported < total) lines.push(csvCell(`AVISO: exportadas ${exported} de ${total} filas`));

  const date = new Date().toISOString().slice(0, 10);
  return new Response("\uFEFF" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="pedidos-${date}.csv"`,
      "cache-control": "no-store",
      "x-total-rows": String(total),
      "x-exported-rows": String(exported),
    },
  });
}
