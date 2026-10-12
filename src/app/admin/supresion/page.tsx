import { redirect } from "next/navigation";
import { isAdmin } from "@/server/adminGuard";
import { getStore } from "@/server/store";
import AdminNav from "@/components/AdminNav";
import type { SuppressionRow } from "@/server/types";

export const dynamic = "force-dynamic";

const STATE: Record<SuppressionRow["state"], [string, string]> = {
  local: ["✅ Hecha en Live (marca sin tienda)", "ok"],
  pendiente: ["⏳ Hecha en Live · enviando a la tienda", "warn"],
  enviado: ["✅ Hecha en Live · la tienda la recibió", "ok"],
  fallido: ["❌ Hecha en Live · la tienda NO la recibió", "bad"],
};
const MSG: Record<string, [string, string]> = {
  ok: ["Listo: se borraron los datos en Live.", "ok"],
  okt: ["Listo: se borraron los datos en Live y se avisa a la tienda en menos de un minuto.", "ok"],
  okc: ["Listo: se borraron los datos en Live. Si la marca vende por la tienda, sus pedidos con ese correo se le reenvían.", "ok"],
  datos: ["Revisa los datos: un pedido (LV-XXXXXXXX), un WhatsApp colombiano (3XXXXXXXXX) o un correo; solo uno.", "err"],
  confirma: ["Marca la casilla de confirmación.", "err"],
  base: ["No se pudo registrar: la base de datos no respondió. Intenta de nuevo.", "err"],
  reintento: ["Se vuelve a enviar a la tienda en menos de un minuto.", "ok"],
  noreintento: ["No se pudo reintentar (solo las que la tienda no recibió).", "err"],
};
const when = (s: string) => new Date(s).toLocaleString("es-CO", { timeZone: "America/Bogota" });
/** El dato del titular solo existe mientras falta reenviarlo; se muestra a medias. */
const LABEL = { pedido: "Pedido", whatsapp: "WhatsApp", correo: "Correo" } as const;
const masked = (r: SuppressionRow) =>
  !r.subject ? `${LABEL[r.kind]} (dato borrado)` : r.kind === "pedido" ? r.subject : `WhatsApp ${r.subject.slice(0, 3)}•••${r.subject.slice(-3)}`;

// Supresión de datos pedida directamente a Live (Ley 1581, T3): Live borra lo suyo y, si la marca vende por la tienda,
// le reenvía la solicitud. Solo el operador.
export default async function Supresion({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  if (!(await isAdmin())) redirect("/admin/login");
  const { m } = await searchParams;
  let brands: { id: string; name: string }[] = [];
  let list: SuppressionRow[] = [];
  try {
    const store = getStore();
    const [campaigns, rows] = await Promise.all([store.listCampaigns(), store.listSuppressions(100)]);
    brands = [...new Map(campaigns.map((c) => [c.brandId, { id: c.brandId, name: c.brand }])).values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
    list = rows;
  } catch {
    return (
      <main className="store admin">
        <AdminNav current="supresion" />
        <p className="err">No se pudo leer la base de datos.</p>
      </main>
    );
  }
  const msg = m ? MSG[m] : undefined;
  return (
    <main className="store admin">
      <AdminNav current="supresion" />
      <header className="adminbar">
        <h1>Borrar datos de una persona</h1>
      </header>
      <p className="hint">
        Para cuando alguien le pide a Live que borre sus datos (Ley 1581). Live anonimiza sus pedidos y borra sus contactos y mensajes del chat
        en esa marca. Si la marca vende por la tienda, la solicitud se le reenvía (por pedido o WhatsApp) y la tienda la ejecuta dentro del plazo legal.
        Escribe un solo dato: el pedido, el WhatsApp o el correo.
      </p>
      {msg && <p className={msg[1]} role={msg[1] === "err" ? "alert" : "status"}>{msg[0]}</p>}
      <form method="post" action="/api/admin/supresion" className="form">
        <label>
          Marca
          <select name="marca" required defaultValue="">
            <option value="" disabled>Elige la marca</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </label>
        <label>
          Pedido de Live (LV-…)
          <input name="pedido" placeholder="LV-1A2B3C4D" autoComplete="off" pattern="\s*[Ll][Vv]-[0-9A-Fa-f]{8}\s*" />
        </label>
        <label>
          o WhatsApp de la persona
          <input name="whatsapp" placeholder="300 123 4567" inputMode="tel" autoComplete="off" />
        </label>
        <label>
          o su correo (a la tienda se le reenvían sus pedidos, nunca el correo)
          <input name="correo" type="email" placeholder="nombre@correo.com" autoComplete="off" />
        </label>
        <label className="check">
          <input type="checkbox" name="confirmo" value="1" required /> La persona lo pidió. Entiendo que no se puede deshacer.
        </label>
        <button className="cta" type="submit">Borrar sus datos</button>
      </form>
      <h2>Solicitudes</h2>
      {list.length === 0 ? (
        <p>Aún no hay solicitudes.</p>
      ) : (
        <ul className="orders">
          {list.map((r) => (
            <li key={r.id}>
              <div className="row">
                <strong>{masked(r)}</strong>
                <time dateTime={r.createdAt}>{when(r.createdAt)}</time>
              </div>
              <p>{r.brand} · {r.localRecords} registro(s) borrados o anonimizados en Live</p>
              <div className={`storebox ${STATE[r.state][1]}`}>
                <p>
                  <strong>{STATE[r.state][0]}</strong>
                  {r.storeRequest && <> · Solicitud <code>{r.storeRequest}</code></>}
                  {r.storeDeadline && <> · plazo de la tienda {r.storeDeadline}</>}
                  {r.state === "pendiente" && r.attempts > 0 && <> · {r.attempts} intento(s)</>}
                </p>
                {r.lastError && r.state !== "enviado" && <p className="err">{r.lastError}</p>}
                {r.state === "fallido" && (
                  <form method="post" action="/api/admin/supresion/reintentar">
                    <input type="hidden" name="id" value={r.id} />
                    <button className="cta small" type="submit">Reintentar envío</button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
