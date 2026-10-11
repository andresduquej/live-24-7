import Link from "next/link";

export default function AdminNav({ current }: { current: "pedidos" | "campanas" | "metricas" | "contactos" | "chat" }) {
  return (
    <nav className="adminnav" aria-label="Panel">
      <Link href="/admin" aria-current={current === "pedidos" ? "page" : undefined}>Pedidos</Link>
      <Link href="/admin/campanas" aria-current={current === "campanas" ? "page" : undefined}>Campañas</Link>
      <Link href="/admin/chat" aria-current={current === "chat" ? "page" : undefined}>Chat</Link>
      <Link href="/admin/contactos" aria-current={current === "contactos" ? "page" : undefined}>Contactos</Link>
      <Link href="/admin/metricas" aria-current={current === "metricas" ? "page" : undefined}>Métricas</Link>
      <form method="post" action="/api/admin/logout" className="inline">
        <button className="link" type="submit">Salir</button>
      </form>
    </nav>
  );
}
