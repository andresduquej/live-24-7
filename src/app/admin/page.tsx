import { redirect } from "next/navigation";
import { isAdmin } from "@/server/adminGuard";
import { getStore } from "@/server/store";
import { ORDER_STATUSES } from "@/server/types";
import { formatCop } from "@/lib/campaigns";
import AdminNav from "@/components/AdminNav";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 25;

export default async function Admin({ searchParams }: { searchParams: Promise<{ p?: string; e?: string }> }) {
  if (!(await isAdmin())) redirect("/admin/login");

  const { p, e } = await searchParams;
  const page = Math.max(1, Math.min(10_000, Number(p) || 1));
  const store = getStore();
  let data;
  try {
    data = await store.listOrders(page, PAGE_SIZE);
  } catch {
    return (
      <main className="store admin">
        <h1>Pedidos</h1>
        <p className="err">No se pudo leer la base de datos. ¿Está aplicado el esquema?</p>
      </main>
    );
  }
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));

  return (
    <main className="store admin">
      <AdminNav current="pedidos" />
      <header className="adminbar">
        <h1>Pedidos ({data.total})</h1>
        <a className="cta small" href="/api/admin/pedidos.csv">Descargar CSV</a>
      </header>
      {store.kind === "memory" && <p className="err">Modo local: los pedidos se pierden al reiniciar.</p>}
      {e === "estado" && <p className="err" role="alert">No se pudo cambiar el estado.</p>}
      {e === "noexiste" && <p className="err" role="alert">Ese pedido ya no existe.</p>}
      {e === "salida" && <p className="err" role="alert">No se pudo cerrar la sesión: la base de datos no respondió. Intenta «Salir» de nuevo.</p>}
      {data.items.length === 0 ? (
        <p>Aún no hay pedidos.</p>
      ) : (
        <ul className="orders">
          {data.items.map((o) => (
            <li key={o.id}>
              <div className="row">
                <strong>{o.code}</strong>
                <time dateTime={o.createdAt}>{new Date(o.createdAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })}</time>
              </div>
              <p>{o.nombres} · <a href={`tel:${o.telefono}`}>{o.telefono}</a></p>
              <p>{o.direccion}{o.complemento ? `, ${o.complemento}` : ""} — {o.municipio}, {o.departamento}</p>
              <p>
                {o.producto} · {o.quantity > 1 ? `${o.quantity} × ${formatCop(o.priceCop)}` : formatCop(o.priceCop)}
                {o.discountCop > 0 && ` − ${formatCop(o.discountCop)}`} · <strong>Total {formatCop(o.totalCop)}</strong>
              </p>
              {o.items.length > 0 && (
                <p className="items">{o.items.map((it, i) => `${i + 1}) ${[it.size, it.color].filter(Boolean).join(" · ")}`).join("   ")}</p>
              )}
              <form method="post" action="/api/admin/pedidos/estado" className="status">
                <input type="hidden" name="id" value={o.id} />
                <input type="hidden" name="p" value={page} />
                <select name="status" defaultValue={o.status} aria-label={`Estado de ${o.code}`}>
                  {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <button className="cta small" type="submit">Guardar</button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <nav className="pager" aria-label="Páginas">
        {page > 1 && <a href={`/admin?p=${page - 1}`}>← Anterior</a>}
        <span>Página {page} de {pages}</span>
        {page < pages && <a href={`/admin?p=${page + 1}`}>Siguiente →</a>}
      </nav>
    </main>
  );
}
