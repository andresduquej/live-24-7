import Link from "next/link";

export default function AdminNav({ current }: { current: "pedidos" | "campanas" | "metricas" }) {
  return (
    <nav className="adminnav" aria-label="Panel">
      <Link href="/admin" aria-current={current === "pedidos" ? "page" : undefined}>Pedidos</Link>
      <Link href="/admin/campanas" aria-current={current === "campanas" ? "page" : undefined}>Campañas</Link>
      <Link href="/admin/metricas" aria-current={current === "metricas" ? "page" : undefined}>Métricas</Link>
      <form method="post" action="/api/admin/logout" className="inline">
        <button className="link" type="submit">Salir</button>
      </form>
    </nav>
  );
}
