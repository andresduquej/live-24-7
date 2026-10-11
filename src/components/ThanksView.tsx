"use client";
// Página de gracias del flujo «por pasos». Los datos vienen de la pestaña del comprador (sessionStorage).
import { useEffect, useState } from "react";
import { initPixels } from "@/lib/pixels";
import type { FormDesign, Pixels } from "@/lib/experience";
import { firePurchase, thanksKey, ThanksCard, type ThanksData } from "./OrderForm";

type Props = {
  slug: string;
  brand: string;
  whatsapp: string;
  showWhatsapp: boolean;
  design: FormDesign;
  pixels: Pixels;
  storeUrl: string;
  storeLabel: string;
};

export default function ThanksView({ slug, brand, whatsapp, showWhatsapp, design, pixels, storeUrl, storeLabel }: Props) {
  const [data, setData] = useState<ThanksData | null | undefined>(undefined);
  useEffect(() => {
    let d: ThanksData | null = null;
    try {
      d = JSON.parse(sessionStorage.getItem(thanksKey(slug)) ?? "null");
    } catch {}
    setData(d);
    initPixels(pixels);
    if (d) firePurchase(d);
  }, [slug, pixels]);

  if (data === undefined) return null;
  if (!data) {
    return (
      <div className="co-thanks">
        <h2>{design.thanks.title}</h2>
        <p className="co-msg">{brand} ya recibió tu pedido.</p>
        <a className="co-btn" href={`/v/${slug}`}>Volver al live</a>
      </div>
    );
  }
  return <ThanksCard data={data} brand={brand} design={design} whatsapp={whatsapp} showWhatsapp={showWhatsapp} slug={slug} storeUrl={storeUrl} storeLabel={storeLabel} />;
}
