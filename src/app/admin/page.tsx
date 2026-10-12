import { redirect } from "next/navigation";
import { isAdmin } from "@/server/adminGuard";
import { getStore } from "@/server/store";
import { ORDER_STATUSES } from "@/server/types";
import { formatCop } from "@/lib/campaigns";
import AdminNav from "@/components/AdminNav";
import { whatsappLink } from "@/lib/order";
import type { StoredOrder } from "@/server/types";

// Estado del envío a la tienda (marcas integradas, contrato §6).
const STORE_LABEL: Record<string, [string, string]> = {
  pendiente_envio: ["⏳ Enviando a la tienda", "wait"],
  enviado: ["✅ En la tienda", "ok"],
  por_revisar: ["⚠️ Por revisar", "warn"],
  rechazado_tienda: ["⛔ Rechazado por la tienda", "bad"],
  sin_enviar: ["❌ Sin enviar (72 h)", "bad"],
  config: ["⚙️ Revisar configuración de la tienda", "warn"],
};
/** Mensaje para avisarle al comprador cuando la tienda no pudo tomar el pedido (B7). */
function apology(o: StoredOrder) {
  const name = o.nombres.split(" ")[0];
  return `Hola ${name}, te escribimos por tu pedido ${o.code} (${o.producto}). Lo sentimos: no lo pudimos procesar${
    o.storeError?.startsWith("sin_stock") ? " porque se agotó una de las referencias" : ""
  }. ¿Te ayudamos a elegir otra opción?`;
}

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
      {e === "encolado" && <p className="ok" role="status">Listo: el pedido se vuelve a enviar a la tienda en menos de un minuto.</p>}
      {e === "tienda" && <p className="err" role="alert">Ese pedido lo maneja la tienda: cambia su estado allá.</p>}
      {e === "reintento" && <p className="err" role="alert">No se pudo reintentar: el envío puede estar en curso (espera unos minutos) o el pedido ya no admite reintento.</p>}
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
              {o.storeState && (
                <div className={`storebox ${STORE_LABEL[o.storeState]?.[1] ?? ""}`}>
                  <p>
                    <strong>{STORE_LABEL[o.storeState]?.[0] ?? o.storeState}</strong>
                    {o.storeCode && <> · Tienda <code>{o.storeCode}</code></>}
                    {o.storeStatus && <> · {o.storeStatus}</>}
                  </p>
                  {o.storeGuide && (
                    <p>
                      🚚 Guía <code>{o.storeGuide}</code>{o.storeCarrier && ` · ${o.storeCarrier}`}
                      {o.storeTrackingUrl && <> · <a href={o.storeTrackingUrl} target="_blank" rel="noopener noreferrer">Rastrear</a></>}
                    </p>
                  )}
                  {o.storeTotalCop !== null && o.storeTotalCop !== undefined && o.storeTotalCop !== o.totalCop && (
                    <p>Total en la tienda: <strong>{formatCop(o.storeTotalCop)}</strong> (Live: {formatCop(o.totalCop)})</p>
                  )}
                  {o.storeError && <p className="err">{o.storeError}</p>}
                  <div className="storeacts">
                    {(o.storeState === "sin_enviar" || o.storeState === "por_revisar" || o.storeState === "config") && !o.suppressedAt && (
                      <form method="post" action="/api/admin/pedidos/reintentar">
                        <input type="hidden" name="id" value={o.id} />
                        <input type="hidden" name="p" value={page} />
                        <button className="cta small" type="submit">{o.storeState === "config" ? "Enviar ahora" : "Reintentar envío"}</button>
                      </form>
                    )}
                    {(o.storeState === "rechazado_tienda" || o.storeState === "por_revisar") && (
                      <a className="cta small wa" href={whatsappLink(`57${o.telefono.slice(-10)}`, apology(o))} target="_blank" rel="noopener noreferrer">
                        Avisar al cliente
                      </a>
                    )}
                  </div>
                </div>
              )}
              {o.storeState ? (
                <p className="hint">Estado: <strong>{o.status}</strong> · lo maneja la tienda (cámbialo allá).</p>
              ) : (
              <form method="post" action="/api/admin/pedidos/estado" className="status">
                <input type="hidden" name="id" value={o.id} />
                <input type="hidden" name="p" value={page} />
                <select name="status" defaultValue={o.status} aria-label={`Estado de ${o.code}`}>
                  {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <button className="cta small" type="submit">Guardar</button>
              </form>
              )}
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
