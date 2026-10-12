import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { hostBrand } from "@/server/hostBrand";
import { getStore } from "@/server/store";

export const dynamic = "force-dynamic";

export default async function Home() {
  // Dominio de una marca: la raíz abre su live publicado más reciente (D-59).
  const hb = await hostBrand();
  if (hb) {
    const slug = await getStore().latestPublishedSlug(hb);
    if (!slug) notFound();
    redirect(`/v/${slug}`);
  }
  return (
    <main className="store">
      <h1>Live 24-7 · prototipo</h1>
      <p><Link href="/v/demo-bebes">Abrir campaña de demostración</Link></p>
    </main>
  );
}
