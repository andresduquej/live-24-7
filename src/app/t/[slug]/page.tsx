import { notFound } from "next/navigation";
import Link from "next/link";
import OrderForm from "@/components/OrderForm";
import { designStyle } from "@/lib/formStyle";
import PixelsInit from "@/components/PixelsInit";
import { formatCop } from "@/lib/campaigns";
import { getStore } from "@/server/store";

export const dynamic = "force-dynamic";

export default async function Store({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await getStore().getPublishedCampaign(slug);
  if (!c) notFound();
  const design = c.experience.form;
  return (
    <main className="store lvpage" style={designStyle(design)}>
      <PixelsInit pixels={c.experience.pixels} />
      <Link href={`/v/${c.slug}`} className="back">← Volver al video</Link>
      <p className="brand">{c.brand}</p>
      <h1>{c.product.name}</h1>
      <p className="price big">{formatCop(c.product.priceCop)}</p>
      <p>{c.product.description}</p>
      <OrderForm
        slug={c.slug}
        brand={c.brand}
        product={c.product.name}
        priceCop={c.product.priceCop}
        options={c.product.options}
        whatsapp={c.whatsapp}
        showForm={c.options.form}
        showWhatsapp={c.options.whatsapp}
        design={design}
      />
    </main>
  );
}
