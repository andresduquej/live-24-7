import { notFound } from "next/navigation";
import ThanksView from "@/components/ThanksView";
import { designStyle } from "@/lib/formStyle";
import { getStore } from "@/server/store";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

// Página de gracias (conversión «Purchase» de los píxeles). Los datos del pedido vienen de la pestaña
// del comprador (sessionStorage): esta URL no expone pedidos de nadie.
export default async function Gracias({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await getStore().getPublishedCampaign(slug);
  if (!c) notFound();
  const f = c.experience.form;
  return (
    <main className="store lvpage thanks" style={designStyle(f)}>
      <ThanksView
        slug={c.slug}
        brand={c.brand}
        whatsapp={c.whatsapp}
        showWhatsapp={c.options.whatsapp && f.thanks.showWhatsapp}
        thanks={f.thanks}
        pixels={c.experience.pixels}
        storeUrl={c.experience.end.storeUrl}
        storeLabel={c.experience.end.storeLabel}
      />
    </main>
  );
}
