import { redirect } from "next/navigation";
import { isAdmin } from "@/server/adminGuard";
import { getStore } from "@/server/store";
import AdminNav from "@/components/AdminNav";
import { INTENTS, INTENT_LABEL, maskPhone, type Intent } from "@/lib/chatIntent";
import { formatTime } from "@/lib/campaignDraft";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 40;
const FILTERS = ["todos", "telefono", ...INTENTS] as const;
type Filter = (typeof FILTERS)[number];
const FU: Record<string, [string, string]> = {
  pendiente: ["⏳ Mensaje programado", "wait"],
  enviado: ["✅ Mensaje enviado", "ok"],
  sin_canal: ["⚙️ Sin enviar: falta conectar Botcake", "warn"],
  fallido: ["❌ Botcake no lo envió", "bad"],
  compro: ["🛍 Ya compró: no se le escribió", "ok"],
  revisar: ["⚠️ Botcake no respondió a tiempo: revisa allá si salió (no se reenvía solo)", "warn"],
};

/** Resalta el teléfono o correo dentro del mensaje. */
function Body({ text, phone, email, hide }: { text: string; phone: string | null; email: string | null; hide: boolean }) {
  const re = /(\+?\s*57[\s.-]*)?3\d{2}[\s.-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}|[^\s@]+@[^\s@]+\.[a-z]{2,}/gi;
  if (!phone && !email) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    parts.push(text.slice(last, m.index), <mark key={m.index}>{hide ? "•••" : m[0]}</mark>);
    last = (m.index ?? 0) + m[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

export default async function ChatAdmin({ searchParams }: { searchParams: Promise<{ p?: string; f?: string }> }) {
  if (!(await isAdmin())) redirect("/admin/login");
  const { p, f } = await searchParams;
  const page = Math.max(1, Math.min(10_000, Number(p) || 1));
  const filter: Filter = (FILTERS as readonly string[]).includes(f ?? "") ? (f as Filter) : "todos";
  let data;
  try {
    data = await getStore().listChat(page, PAGE_SIZE, filter);
  } catch {
    return (
      <main className="store admin">
        <AdminNav current="chat" />
        <p className="err">No se pudo leer el chat. ¿Está aplicada la migración 10?</p>
      </main>
    );
  }
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const q = (o: Record<string, string | number>) => `/admin/chat?${new URLSearchParams({ f: filter, p: String(page), ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) })}`;
  return (
    <main className="store admin">
      <AdminNav current="chat" />
      <header className="adminbar">
        <h1>Chat del live ({data.total})</h1>
      </header>
      <p className="hint">
        Lo que escriben los visitantes. Si alguien deja su WhatsApp, el live le pide autorización; solo a quien autoriza se le
        escribe automáticamente (Botcake) con su enlace personal a la campaña.
      </p>
      <nav className="chips" aria-label="Filtro">
        {FILTERS.map((x) => (
          <a key={x} href={q({ f: x, p: 1 })} className={`chipf${x === filter ? " on" : ""}`}>
            {x === "todos" ? "Todos" : x === "telefono" ? "📱 Con teléfono" : INTENT_LABEL[x as Intent]}
          </a>
        ))}
      </nav>
      {data.items.length === 0 ? (
        <p>Aún no hay mensajes{filter !== "todos" ? " con este filtro" : ""}.</p>
      ) : (
        <ul className="chatlist">
          {data.items.map((m) => (
            <li key={m.id} className={m.phone ? "hasphone" : ""}>
              <div className="row">
                <strong>{m.viewerName}</strong>
                <span className={`intent i-${m.intent}`}>{INTENT_LABEL[m.intent]}</span>
                <time dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })}</time>
              </div>
              <p className="msg"><Body text={m.body} phone={m.phone} email={m.email} hide={!m.lead} /></p>
              <p className="meta">
                {m.campaign}
                {m.atSecond !== null && <> · en el minuto {formatTime(m.atSecond)} del video</>}
              </p>
              {m.phone && (
                <div className={`storebox ${m.lead ? FU[m.lead.followupState ?? ""]?.[1] ?? "ok" : "warn"}`}>
                  <p>
                    📱 {m.lead ? <a href={`https://wa.me/${m.phone}`} target="_blank" rel="noopener noreferrer">+{m.phone}</a> : maskPhone(m.phone)} ·{" "}
                    {m.lead ? <strong>✅ Autorizó que le escriban</strong> : <strong>⚠️ No ha autorizado: no se le escribe automáticamente</strong>}
                  </p>
                  {m.lead && (
                    <>
                      <p>{FU[m.lead.followupState ?? ""]?.[0] ?? "Sin seguimiento"}{m.lead.followupError ? ` (${m.lead.followupError})` : ""}</p>
                      {m.lead.refCode && (
                        <p>
                          Enlace: <code>/v/{m.slug}?r={m.lead.refCode}</code>
                          {m.lead.lastVisitAt && <> · 👀 Entró {new Date(m.lead.lastVisitAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })}</>}
                          {m.lead.orders > 0 && <> · <strong>🛍 Compró ({m.lead.orders})</strong></>}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <nav className="pager" aria-label="Páginas">
        {page > 1 && <a href={q({ p: page - 1 })}>← Anterior</a>}
        <span>Página {page} de {pages}</span>
        {page < pages && <a href={q({ p: page + 1 })}>Siguiente →</a>}
      </nav>
    </main>
  );
}
