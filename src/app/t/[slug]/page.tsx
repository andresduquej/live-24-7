import { notFound } from "next/navigation";
import Link from "next/link";
import OrderForm from "@/components/OrderForm";
import { getCampaign, formatCop } from "@/lib/campaigns";

export default async function Store({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = getCampaign(slug);
  if (!c) notFound();
  return (
    <main className="store">
      <Link href={`/v/${c.slug}`} className="back">← Volver al video</Link>
      <p className="brand">{c.brand}</p>
      <h1>{c.product.name}</h1>
      <p className="price big">{formatCop(c.product.priceCop)}</p>
      <p>{c.product.description}</p>
      <OrderForm
        slug={c.slug}
        product={c.product.name}
        whatsapp={c.whatsapp}
        showForm={c.options.form}
        showWhatsapp={c.options.whatsapp}
      />
    </main>
  );
}
