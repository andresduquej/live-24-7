import { notFound } from "next/navigation";
import Link from "next/link";
import OrderForm from "@/components/OrderForm";
import { designStyle } from "@/lib/formStyle";
import PixelsInit from "@/components/PixelsInit";
import { getStore } from "@/server/store";
import { withStorePolicy } from "@/server/storePolicy";
import { hostBrand } from "@/server/hostBrand";

export const dynamic = "force-dynamic";

export default async function Store({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await getStore().getPublishedCampaign(slug);
  const c = found && (await withStorePolicy(found));
  if (!c) notFound();
  const hb = await hostBrand();
  if (hb && hb !== c.brandId) notFound(); // dominio de otra marca (D-59)
  const design = c.experience.form;
  return (
    <main className="co-page" style={designStyle(design)}>
      <PixelsInit pixels={c.experience.pixels} />
      <nav className="co-topbar">
        <Link href={`/v/${c.slug}`}>← Volver al video</Link>
        <strong>{c.brand}</strong>
      </nav>
      <OrderForm
        slug={c.slug}
        brand={c.brand}
        product={c.product.name}
        description={c.product.description}
        priceCop={c.product.priceCop}
        options={c.product.options}
        whatsapp={c.whatsapp}
        showForm={c.options.form}
        showWhatsapp={c.options.whatsapp}
        design={design}
        images={c.experience.showcase.images}
        flash={c.experience.flash}
        storeUrl={c.experience.end.storeUrl}
        storeLabel={c.experience.end.storeLabel}
      />
    </main>
  );
}
