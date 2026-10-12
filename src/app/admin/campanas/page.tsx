import Link from "next/link";
import { redirect } from "next/navigation";
import AdminNav from "@/components/AdminNav";
import { formatCop } from "@/lib/campaigns";
import { campaignAccess } from "@/server/adminGuard";
import { getStore } from "@/server/store";

export const dynamic = "force-dynamic";
const LABEL = { draft: "Borrador", published: "Publicada", paused: "Pausada" } as const;

export default async function Campaigns() {
  const role = await campaignAccess();
  if (!role) redirect("/admin/login");
  const editor = role === "admin" ? null : role.brandId;
  let list;
  let brandName: string | undefined;
  try {
    list = await getStore().listCampaigns();
    if (editor) {
      list = list.filter((c) => c.brandId === editor); // editor de marca: solo las suyas (A8)
      brandName = (await getStore().brandInfo(editor))?.name ?? "la marca";
    }
  } catch {
    return (
      <main className="store admin">
        <AdminNav current="campanas" editor={editor ? "la marca" : undefined} />
        <p className="err">No se pudo leer la base de datos.</p>
      </main>
    );
  }
  return (
    <main className="store admin">
      <AdminNav current="campanas" editor={brandName} />
      <header className="adminbar">
        <h1>Campañas ({list.length})</h1>
        <Link className="cta small" href="/admin/campanas/nueva">+ Nueva campaña</Link>
      </header>
      {list.length === 0 ? (
        <p>Aún no hay campañas.</p>
      ) : (
        <ul className="orders">
          {list.map((c) => (
            <li key={c.id}>
              <div className="row">
                <strong><Link href={`/admin/campanas/${c.id}`}>{c.internalName}</Link></strong>
                <span className={`pill ${c.status}`}>{LABEL[c.status]}</span>
              </div>
              <p>{c.brand} · {c.product} · {formatCop(c.priceCop)}</p>
              <p><code>/v/{c.slug}</code></p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
