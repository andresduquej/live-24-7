"use client";
import { useEffect, useState } from "react";
import { formatCop } from "@/lib/campaigns";
import { orderWhatsappText, whatsappLink } from "@/lib/order";
import { initPixels, pixel } from "@/lib/pixels";
import type { FormDesign, Pixels } from "@/lib/experience";
import { thanksKey, type ThanksData } from "./OrderForm";
import { track } from "@/lib/track";

type Props = {
  slug: string;
  brand: string;
  whatsapp: string;
  showWhatsapp: boolean;
  thanks: FormDesign["thanks"];
  pixels: Pixels;
  storeUrl: string;
  storeLabel: string;
};

export default function ThanksView({ slug, brand, whatsapp, showWhatsapp, thanks, pixels, storeUrl, storeLabel }: Props) {
  const [data, setData] = useState<ThanksData | null | undefined>(undefined);
  useEffect(() => {
    let d: ThanksData | null = null;
    try {
      d = JSON.parse(sessionStorage.getItem(thanksKey(slug)) ?? "null");
    } catch {}
    setData(d);
    initPixels(pixels);
    // La compra se cuenta una sola vez por pedido aunque recarguen la página.
    if (d) {
      const sentKey = `lv_purchase_${d.code}`;
      let already = false;
      try {
        already = sessionStorage.getItem(sentKey) === "1";
        sessionStorage.setItem(sentKey, "1");
      } catch {}
      if (!already) pixel("Purchase", { value: d.q.totalCop, contentName: d.order.producto, eventId: d.eventId, orderCode: d.code });
    }
  }, [slug, pixels]);

  if (data === undefined) return null;
  if (!data) {
    return (
      <section className="done">
        <h1>{thanks.title}</h1>
        <p>{brand} ya recibió tu pedido.</p>
        <a className="cta" href={`/v/${slug}`}>Volver al live</a>
      </section>
    );
  }
  const msg = thanks.message.replaceAll("{codigo}", data.code).replaceAll("{total}", formatCop(data.q.totalCop)).replaceAll("{marca}", brand);
  return (
    <section className="done">
      <div className="thanksicon" aria-hidden="true">✓</div>
      <h1>{thanks.title}</h1>
      <p>{msg}</p>
      <div className="thanksbox">
        <p><strong>{data.order.producto}</strong> · {data.q.qty > 1 ? data.q.label : "1 unidad"}</p>
        {data.items.length > 0 && <p className="items">{data.items.map((it, i) => `${i + 1}) ${[it.size, it.color].filter(Boolean).join(" · ")}`).join("   ")}</p>}
        <p>Total: <strong>{formatCop(data.q.totalCop)}</strong> · contra entrega</p>
        <p>{data.order.direccion}, {data.order.municipio}</p>
      </div>
      {showWhatsapp && (
        <a className="cta wa" onClick={() => track(slug, "wa_click")} href={whatsappLink(whatsapp, orderWhatsappText(data.code, data.order, data.q, data.items))}>
          {thanks.whatsappLabel}
        </a>
      )}
      {storeUrl && <a className="cta ghost" href={storeUrl} target="_blank" rel="noopener noreferrer">{storeLabel}</a>}
      <a className="link" href={`/v/${slug}`}>Volver al live</a>
    </section>
  );
}
