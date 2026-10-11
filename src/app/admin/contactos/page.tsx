import { redirect } from "next/navigation";
import { isAdmin } from "@/server/adminGuard";
import { getStore } from "@/server/store";
import AdminNav from "@/components/AdminNav";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 50;

// Contactos de "Avísame del próximo live u ofertas" (D-35): para el CRM y el remarketing.
export default async function Contactos({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  if (!(await isAdmin())) redirect("/admin/login");
  const { p } = await searchParams;
  const page = Math.max(1, Math.min(10_000, Number(p) || 1));
  let data;
  try {
    data = await getStore().listLeads(page, PAGE_SIZE);
  } catch {
    return (
      <main className="store admin">
        <AdminNav current="contactos" />
        <p className="err">No se pudo leer la base de datos.</p>
      </main>
    );
  }
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  return (
    <main className="store admin">
      <AdminNav current="contactos" />
      <header className="adminbar">
        <h1>Contactos ({data.total})</h1>
        <a className="cta small" href="/api/admin/contactos.csv">Descargar CSV para el CRM</a>
      </header>
      <p className="hint">Personas que pidieron que les avisen del próximo live u ofertas, con su autorización (Ley 1581).</p>
      {data.items.length === 0 ? (
        <p>Aún no hay contactos.</p>
      ) : (
        <ul className="orders">
          {data.items.map((l) => (
            <li key={l.id}>
              <div className="row">
                <strong>{l.whatsapp ? `+${l.whatsapp}` : l.email}</strong>
                <span>{new Date(l.createdAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })}</span>
              </div>
              {l.whatsapp && l.email && <p>{l.email}</p>}
              <p>{l.brand} · {l.campaign}</p>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="pager">
          {page > 1 && <a href={`/admin/contactos?p=${page - 1}`}>← Anteriores</a>}
          <span>Página {page} de {pages}</span>
          {page < pages && <a href={`/admin/contactos?p=${page + 1}`}>Siguientes →</a>}
        </nav>
      )}
    </main>
  );
}
