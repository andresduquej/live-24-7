// Variantes y paquetes del producto (tallas, colores, "Pack x3"). Compartido cliente/servidor.
// El precio SIEMPRE lo calcula el servidor con quote(); el navegador solo elige paquete y variantes.

export type PackTier = { qty: number; totalCop: number; label: string };
export type ProductOptions = { sizes: string[]; colors: string[]; tiers: PackTier[] };
export type OrderItem = { size: string; color: string };
export type Quote = { qty: number; unitCop: number; subtotalCop: number; discountCop: number; totalCop: number; label: string };

export const MAX_QTY = 20;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const clean = (v: unknown, max: number) =>
  typeof v === "string" ? Array.from(v.replace(CONTROL, " ").trim()).slice(0, max).join("").trim() : "";

function list(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const s = clean(x, maxLen);
    if (s && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function emptyOptions(): ProductOptions {
  return { sizes: [], colors: [], tiers: [] };
}

/** Normaliza lo que llega de la base o del editor: sin duplicados, límites y paquetes coherentes con el precio. */
export function normalizeOptions(raw: unknown, unitCop: number): ProductOptions {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const tiers: PackTier[] = [];
  if (Array.isArray(r.tiers)) {
    for (const t of r.tiers) {
      const o = (t ?? {}) as Record<string, unknown>;
      const qty = Number(o.qty), total = Number(o.totalCop);
      if (!Number.isInteger(qty) || qty < 2 || qty > MAX_QTY) continue;
      if (!Number.isInteger(total) || total <= 0 || total > 100_000_000) continue;
      if (tiers.some((x) => x.qty === qty)) continue;
      tiers.push({ qty, totalCop: total, label: clean(o.label, 40) || `Pack x${qty}` });
      if (tiers.length >= 6) break;
    }
  }
  tiers.sort((a, b) => a.qty - b.qty);
  // Solo se ofrecen paquetes coherentes (A-009 R3-01/R3-03); el editor avisa con validateOptions.
  const ok: PackTier[] = [];
  for (const t of tiers) if (!tierProblem(t, ok[ok.length - 1], unitCop)) ok.push(t);
  return { sizes: list(r.sizes, 12, 20), colors: list(r.colors, 20, 24), tiers: ok };
}

/** Descuento máximo de un paquete frente a las unidades sueltas (A-009 R3-01): evita precios mal escritos. */
export const MAX_DISCOUNT = 0.7;

/** Problema de un paquete respecto al anterior (ordenados por cantidad) o null si es coherente. */
export function tierProblem(t: PackTier, prev: PackTier | undefined, unitCop: number): string | null {
  if (!Number.isInteger(t.qty) || t.qty < 2 || t.qty > MAX_QTY) return `Paquete de ${t.qty}: la cantidad va de 2 a ${MAX_QTY}`;
  if (!Number.isInteger(t.totalCop) || t.totalCop <= 0) return `Paquete de ${t.qty}: precio no válido`;
  if (unitCop > 0) {
    if (t.totalCop > t.qty * unitCop) return `Paquete de ${t.qty}: cuesta más que ${t.qty} unidades sueltas`;
    if (t.totalCop < Math.ceil(t.qty * unitCop * (1 - MAX_DISCOUNT)))
      return `Paquete de ${t.qty}: $${t.totalCop.toLocaleString("es-CO")} es más del ${MAX_DISCOUNT * 100} % de descuento. ¿Precio mal escrito?`;
  }
  const n = /x\s*(\d+)/i.exec(t.label)?.[1];
  if (n && Number(n) !== t.qty) return `Paquete de ${t.qty}: la etiqueta «${t.label}» dice otra cantidad`;
  if (prev) {
    if (t.totalCop <= prev.totalCop) return `Paquete de ${t.qty}: debe costar más que el de ${prev.qty}`;
    if (t.totalCop / t.qty > prev.totalCop / prev.qty) return `Paquete de ${t.qty}: sale más caro por unidad que el de ${prev.qty}`;
  }
  return null;
}

/** Paquetes que ve el comprador: 1 unidad + los configurados. */
export function packChoices(o: ProductOptions, unitCop: number): Quote[] {
  return [1, ...o.tiers.map((t) => t.qty)].map((q) => quote(o, unitCop, q)!).filter(Boolean);
}

/** Precio de `qty` unidades: 1 o un paquete configurado. null si esa cantidad no se ofrece. */
export function quote(o: ProductOptions, unitCop: number, qty: number): Quote | null {
  if (qty === 1) return { qty: 1, unitCop, subtotalCop: unitCop, discountCop: 0, totalCop: unitCop, label: "1 unidad" };
  const t = o.tiers.find((x) => x.qty === qty);
  if (!t) return null;
  const subtotal = qty * unitCop;
  return { qty, unitCop, subtotalCop: subtotal, discountCop: subtotal - t.totalCop, totalCop: t.totalCop, label: t.label };
}

/** Las variantes elegidas deben existir y ser una por unidad. Devuelve el error o null. */
export function validateItems(o: ProductOptions, qty: number, raw: unknown): { items: OrderItem[]; error: string | null } {
  const needs = o.sizes.length > 0 || o.colors.length > 0;
  if (!needs) return { items: [], error: null };
  const arr = Array.isArray(raw) ? raw.slice(0, MAX_QTY) : [];
  const items: OrderItem[] = arr.map((x) => {
    const r = (x ?? {}) as Record<string, unknown>;
    return { size: typeof r.size === "string" ? r.size : "", color: typeof r.color === "string" ? r.color : "" };
  });
  if (items.length !== qty) return { items, error: "Elige talla y color de cada unidad" };
  for (const [i, it] of items.entries()) {
    if (o.sizes.length && !o.sizes.includes(it.size)) return { items, error: `Elige la talla de la unidad ${i + 1}` };
    if (o.colors.length && !o.colors.includes(it.color)) return { items, error: `Elige el color de la unidad ${i + 1}` };
    if (!o.sizes.length) it.size = "";
    if (!o.colors.length) it.color = "";
  }
  return { items, error: null };
}

export function itemsText(items: OrderItem[]): string {
  return items.map((it, i) => `${i + 1}) ${[it.size, it.color].filter(Boolean).join(" · ")}`).join("\n");
}

// ── Editor: texto ↔ opciones ──────────────────────────────────────────────
export const splitList = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

/** "3 = 60000 Pack x3" por línea. */
export function parseTiers(text: string): { tiers: PackTier[]; errors: string[] } {
  const tiers: PackTier[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    // Precio: 60000 o 60.000 (miles con punto). La etiqueta, si va, empieza tras un espacio y no por número.
    const m = /^(\d{1,2})\s*=\s*\$?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:\s+(\D.*))?$/.exec(line);
    if (!m) return void errors.push(`Paquete línea ${i + 1}: usa «3 = 60000 Pack x3» (sin espacios, comas ni «k» en el precio)`);
    tiers.push({ qty: Number(m[1]), totalCop: Number(m[2].replace(/\./g, "")), label: m[3]?.trim() || `Pack x${m[1]}` });
  });
  return { tiers, errors };
}

export const formatTiers = (t: PackTier[]) => t.map((x) => `${x.qty} = ${x.totalCop} ${x.label}`).join("\n");

/** Errores para el editor (lo que normalizeOptions descartaría en silencio). */
export function validateOptions(o: ProductOptions, unitCop: number): string | null {
  if (new Set(o.tiers.map((t) => t.qty)).size !== o.tiers.length) return "Hay dos paquetes con la misma cantidad";
  const sorted = [...o.tiers].sort((a, b) => a.qty - b.qty);
  for (const [i, t] of sorted.entries()) {
    const p = tierProblem(t, sorted[i - 1], unitCop);
    if (p) return p;
  }
  if (o.tiers.length > 6) return "Máximo 6 paquetes";
  if (o.sizes.length > 12 || o.colors.length > 20) return "Máximo 12 tallas y 20 colores";
  return null;
}
