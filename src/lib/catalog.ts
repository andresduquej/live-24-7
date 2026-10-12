// Catálogo de la tienda para el live (N2 ampliado, RESPUESTA-4 §4 / A6): Live importa nombre, precio, tallas,
// colores, recargos por talla, SKU por variante, paquetes y upsell, en vez de escribirlos a mano.
// La tienda es la fuente de verdad del precio (decisión 8): si cambia, Live debe volver a importar (si no, 409).
import { SKU_RE, skuKey, type PackTier, type ProductOptions } from "./pricing.ts";

export type CatalogVariant = { sku: string; talla: string; color: string; precio: number; disponible: boolean };
export type CatalogUpsell = { sku: string; nombre: string; imagen: string | null; precio: number; precioOferta: number; activo: boolean; disponible: boolean };
export type CatalogProduct = {
  productoId: string; nombre: string; imagen: string | null; disponibleLive: boolean; precioBase: number;
  variantes: CatalogVariant[]; paquetes: { cantidad: number; total: number; etiqueta: string }[]; upsell: CatalogUpsell | null;
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");
const money = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 50_000_000 ? v : null);
const img = (v: unknown) => (typeof v === "string" && /^https:\/\/[^\s"'<>]{4,490}$/.test(v) ? v : null);

/** Valida la respuesta de la tienda: lo que no cumple el contrato se descarta (nunca se confía a ciegas). */
export function parseCatalog(raw: unknown): CatalogProduct[] {
  if (!Array.isArray(raw)) return [];
  const out: CatalogProduct[] = [];
  for (const r of raw.slice(0, 500)) {
    const p = (r ?? {}) as Record<string, unknown>;
    const nombre = str(p.nombre, 120), base = money(p.precioBase);
    if (!nombre || base === null || base <= 0 || p.disponibleLive !== true) continue;
    const variantes = (Array.isArray(p.variantes) ? p.variantes : []).slice(0, 200).flatMap((x) => {
      const v = (x ?? {}) as Record<string, unknown>;
      const sku = str(v.sku, 60), precio = money(v.precio);
      return SKU_RE.test(sku) && precio !== null && precio > 0
        ? [{ sku, talla: str(v.talla, 20), color: str(v.color, 30), precio, disponible: v.disponible === true }]
        : [];
    });
    const paquetes = (Array.isArray(p.paquetes) ? p.paquetes : []).slice(0, 10).flatMap((x) => {
      const t = (x ?? {}) as Record<string, unknown>;
      const cantidad = typeof t.cantidad === "number" && Number.isInteger(t.cantidad) && t.cantidad >= 2 && t.cantidad <= 20 ? t.cantidad : null;
      const total = money(t.total);
      return cantidad && total ? [{ cantidad, total, etiqueta: str(t.etiqueta, 40) || `Pack x${cantidad}` }] : [];
    });
    const u = (p.upsell ?? null) as Record<string, unknown> | null;
    const up = u && SKU_RE.test(str(u.sku, 60)) && str(u.nombre, 120) && money(u.precio) !== null && money(u.precioOferta)
      ? { sku: str(u.sku, 60), nombre: str(u.nombre, 120), imagen: img(u.imagen), precio: money(u.precio)!, precioOferta: money(u.precioOferta)!, activo: u.activo === true, disponible: u.disponible !== false }
      : null;
    out.push({ productoId: str(p.productoId, 60), nombre, imagen: img(p.imagen), disponibleLive: true, precioBase: base, variantes, paquetes, upsell: up });
  }
  return out;
}

export type Imported = {
  name: string; priceCop: number; options: ProductOptions; image: string | null; upsell: CatalogUpsell | null;
  /** Avisos para el operador (agotados, recargos que dependen del color…). */
  warnings: string[];
};

/** Convierte un producto del catálogo a la configuración del producto de Live. */
export function importProduct(p: CatalogProduct): Imported {
  const warnings: string[] = [];
  const vs = p.variantes;
  const sizes = [...new Set(vs.map((v) => v.talla).filter(Boolean))];
  const colors = [...new Set(vs.map((v) => v.color).filter(Boolean))];
  // Precio de Live = el más bajo de las variantes (la talla «base»); el resto, recargo por talla.
  const price = vs.length ? Math.min(...vs.map((v) => v.precio)) : p.precioBase;
  const sizeExtra: Record<string, number> = {};
  for (const s of sizes) {
    const ps = [...new Set(vs.filter((v) => v.talla === s).map((v) => v.precio))];
    if (ps.length > 1) warnings.push(`La talla ${s} tiene precios distintos según el color: Live usa el mayor (la tienda respondería 409 en los otros)`);
    const extra = Math.max(...ps) - price;
    if (extra > 0) sizeExtra[s] = extra;
  }
  if (!sizes.length && new Set(vs.map((v) => v.precio)).size > 1) warnings.push("Los colores tienen precios distintos: Live no maneja recargo por color");
  const skus: Record<string, string> = {};
  for (const v of vs) skus[skuKey(v.talla, v.color)] = v.sku;
  // Combinaciones que la tienda no tiene: no se pueden vender.
  const missing = (sizes.length ? sizes : [""]).flatMap((s) => (colors.length ? colors : [""]).map((c) => skuKey(s, c))).filter((k) => !skus[k]);
  if (missing.length) warnings.push(`La tienda no tiene ${missing.length} combinación(es) de talla y color (${missing.slice(0, 3).map((k) => k.replace("|", " · ")).join(", ")}…): quítalas o pídelas en la tienda`);
  const out = vs.filter((v) => !v.disponible);
  if (out.length) warnings.push(`Agotado en la tienda: ${out.slice(0, 5).map((v) => [v.talla, v.color].filter(Boolean).join(" · ") || v.sku).join(", ")}${out.length > 5 ? ` y ${out.length - 5} más` : ""}. Si alguien lo pide, la tienda lo rechaza`);
  const tiers: PackTier[] = p.paquetes.map((t) => ({ qty: t.cantidad, totalCop: t.total, label: t.etiqueta }));
  if (p.upsell && !p.upsell.activo) warnings.push("El upsell de este producto está apagado en la tienda");
  else if (p.upsell && !p.upsell.disponible) warnings.push("El upsell de este producto está agotado en la tienda: no se importa (la tienda rechazaría el pedido)");
  const upsell = p.upsell?.activo && p.upsell.disponible ? p.upsell : null;
  return { name: p.nombre, priceCop: price, options: { sizes, colors, tiers, sizeExtra, skus }, image: p.imagen, upsell, warnings };
}
