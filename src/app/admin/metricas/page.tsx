import { redirect } from "next/navigation";
import AdminNav from "@/components/AdminNav";
import { isAdmin } from "@/server/adminGuard";
import { getStore } from "@/server/store";
import type { CampaignMetrics } from "@/server/types";

export const dynamic = "force-dynamic";
const RANGES = { "1": "Hoy (24 h)", "7": "7 días", "30": "30 días", "90": "90 días" } as const;
type Range = keyof typeof RANGES;

const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)} %` : "—");
const n = (x: number) => x.toLocaleString("es-CO");

function total(list: CampaignMetrics[]): CampaignMetrics {
  const sum = (k: keyof CampaignMetrics) => list.reduce((a, m) => a + (m[k] as number), 0);
  return {
    campaignId: "total",
    slug: "",
    internalName: "Total",
    brand: "",
    status: "",
    visitas: sum("visitas"),
    reproducciones: sum("reproducciones"),
    minutos: Math.round(sum("minutos") * 10) / 10,
    finalizaron: sum("finalizaron"),
    clicTienda: sum("clicTienda"),
    formularios: sum("formularios"),
    clicWhatsapp: sum("clicWhatsapp"),
    pedidos: sum("pedidos"),
  };
}

function Funnel({ m }: { m: CampaignMetrics }) {
  const rows: [string, number, string][] = [
    ["Visitas", m.visitas, ""],
    ["Reprodujeron", m.reproducciones, pct(m.reproducciones, m.visitas)],
    ["Vieron hasta el final", m.finalizaron, pct(m.finalizaron, m.reproducciones)],
    ["Visitaron la tienda", m.clicTienda, pct(m.clicTienda, m.visitas)],
    ["Enviaron formulario", m.formularios, pct(m.formularios, m.clicTienda)],
    ["Clic en WhatsApp", m.clicWhatsapp, pct(m.clicWhatsapp, m.clicTienda)],
  ];
  return (
    <table className="funnel">
      <tbody>
        {rows.map(([label, v, p]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{n(v)}</td>
            <td className="muted">{p}</td>
          </tr>
        ))}
        <tr>
          <th scope="row">Minutos vistos</th>
          <td>{n(m.minutos)}</td>
          <td className="muted">{m.reproducciones > 0 ? `${(m.minutos / m.reproducciones).toLocaleString("es-CO", { maximumFractionDigits: 1 })} min/persona` : "—"}</td>
        </tr>
        <tr>
          <th scope="row">Pedidos recibidos</th>
          <td>
            <strong>{n(m.pedidos)}</strong>
          </td>
          <td className="muted">{pct(m.pedidos, m.visitas)} de visitas</td>
        </tr>
      </tbody>
    </table>
  );
}

// Caché corta por periodo (A-005 M-02): recargar el panel no repite la consulta cada vez.
const cache = new Map<Range, { at: number; data: CampaignMetrics[] }>();
async function cachedMetrics(range: Range, since: Date): Promise<CampaignMetrics[]> {
  const hit = cache.get(range);
  if (hit && Date.now() - hit.at < 60_000) return hit.data;
  const data = await getStore().campaignMetrics(since);
  cache.set(range, { at: Date.now(), data });
  return data;
}

export default async function Metrics({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  if (!(await isAdmin())) redirect("/admin/login");
  const { r } = await searchParams;
  const range: Range = r && Object.hasOwn(RANGES, r) ? (r as Range) : "7"; // A-005 M-05
  const since = new Date(Date.now() - Number(range) * 86_400_000);
  let list: CampaignMetrics[];
  try {
    list = await cachedMetrics(range, since);
  } catch {
    return (
      <main className="store admin">
        <AdminNav current="metricas" />
        <p className="err">No se pudo leer la base de datos.</p>
      </main>
    );
  }
  return (
    <main className="store admin">
      <AdminNav current="metricas" />
      <header className="adminbar">
        <h1>Métricas</h1>
      </header>
      <nav className="ranges" aria-label="Periodo">
        {(Object.keys(RANGES) as Range[]).map((k) => (
          <a key={k} href={`/admin/metricas?r=${k}`} aria-current={k === range ? "page" : undefined}>
            {RANGES[k]}
          </a>
        ))}
      </nav>
      <p className="hint">Navegadores únicos (sesión de 12 h) que abrieron cada campaña, en cada paso. Datos con hasta 1 minuto de retraso. Los comentarios programados de la marca no cuentan como actividad.</p>
      {list.length > 1 && (
        <section className="metric">
          <h2>Todas las campañas <small>(suma de sesiones por campaña)</small></h2>
          <Funnel m={total(list)} />
        </section>
      )}
      {list.map((m) => (
        <section key={m.campaignId} className="metric">
          <h2>
            {m.internalName}{" "}
            <small>
              · {m.brand} · <code>/v/{m.slug}</code>
            </small>
          </h2>
          <Funnel m={m} />
        </section>
      ))}
      {list.length === 0 && <p>Aún no hay campañas.</p>}
    </main>
  );
}
