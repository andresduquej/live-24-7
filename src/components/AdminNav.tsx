import Link from "next/link";

/** editor: sesión de una marca abierta desde la tienda (A8): solo ve sus campañas. */
export default function AdminNav({ current, editor }: { current: "pedidos" | "campanas" | "metricas" | "contactos" | "chat" | "supresion"; editor?: string }) {
  if (editor)
    return (
      <nav className="adminnav" aria-label="Panel">
        <Link href="/admin/campanas" aria-current={current === "campanas" ? "page" : undefined}>Lives de {editor}</Link>
        <form method="post" action="/api/admin/logout" className="inline">
          <button className="link" type="submit">Salir</button>
        </form>
      </nav>
    );
  return (
    <nav className="adminnav" aria-label="Panel">
      <Link href="/admin" aria-current={current === "pedidos" ? "page" : undefined}>Pedidos</Link>
      <Link href="/admin/campanas" aria-current={current === "campanas" ? "page" : undefined}>Campañas</Link>
      <Link href="/admin/chat" aria-current={current === "chat" ? "page" : undefined}>Chat</Link>
      <Link href="/admin/contactos" aria-current={current === "contactos" ? "page" : undefined}>Contactos</Link>
      <Link href="/admin/metricas" aria-current={current === "metricas" ? "page" : undefined}>Métricas</Link>
      <Link href="/admin/supresion" aria-current={current === "supresion" ? "page" : undefined}>Borrar datos</Link>
      <form method="post" action="/api/admin/logout" className="inline">
        <button className="link" type="submit">Salir</button>
      </form>
    </nav>
  );
}
