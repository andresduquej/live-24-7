// Validación del formulario de pedido (D-17). Se usa en el navegador y en el servidor.
import { itemsText, type OrderItem, type Quote } from "./pricing.ts";
import divipola from "../data/divipola.json" with { type: "json" };

/** Departamentos y municipios oficiales (DANE, DIVIPOLA vía datos.gov.co). */
export const DIVIPOLA = divipola as Record<string, string[]>;

/** Nombre con el que la gente busca su municipio; el valor guardado sigue siendo el oficial. */
const COMMON_NAMES: Record<string, string> = {
  "Santiago de Cali": "Cali",
  "San José de Cúcuta": "Cúcuta",
  "Cartagena de Indias": "Cartagena",
  "San Andrés de Tumaco": "Tumaco",
  "Villa de San Diego de Ubaté": "Ubaté",
  "Santiago de Tolú": "Tolú",
};

/** Zonas de envío (D-55): lo excluido no aparece en el formulario. «Dep» = todo el departamento; «Dep|Municipio» = uno. */
export type Coverage = { excluded: string[] };
export const COVERAGE_ALL: Coverage = { excluded: [] };

/** P-49: nombres legibles de las zonas sin envío («Municipio (Departamento)» o «Departamento (todo el departamento)»),
 *  sin claves desconocidas ni repetidas y ordenados. */
export function coverageLabels(excluded: string[]): string[] {
  return normalizeCoverage({ excluded }).excluded
    .map((k) => {
      const [d, m] = k.split("|");
      return m ? `${m} (${d})` : `${d} (todo el departamento)`;
    })
    .sort((a, b) => a.localeCompare(b, "es"));
}

export function normalizeCoverage(raw: unknown): Coverage {
  const list = Array.isArray((raw as Coverage | null)?.excluded) ? (raw as Coverage).excluded : [];
  const out = new Set<string>();
  for (const k of list.slice(0, 1500)) {
    if (typeof k !== "string") continue;
    const [d, m, extra] = k.split("|");
    if (extra !== undefined || !DIVIPOLA[d]) continue;
    if (m === undefined || DIVIPOLA[d].includes(m)) out.add(k);
  }
  // Departamento entero excluido: sobran sus municipios sueltos.
  return { excluded: [...out].filter((k) => !k.includes("|") || !out.has(k.split("|")[0])).sort() };
}

export function coverageAllows(c: Coverage | undefined, dep: string, mun?: string): boolean {
  const x = c?.excluded ?? [];
  if (x.includes(dep)) return false;
  if (mun === undefined) return (DIVIPOLA[dep] ?? []).some((m) => !x.includes(`${dep}|${m}`));
  return !x.includes(`${dep}|${mun}`);
}

/** Departamentos que aparecen en el formulario (con al menos un municipio habilitado). */
export function departamentosFor(c?: Coverage): string[] {
  return Object.keys(DIVIPOLA).filter((d) => coverageAllows(c, d));
}

/** Municipios de un departamento como {valor oficial, etiqueta común}, ordenados por la etiqueta. */
export function municipioOptions(departamento: string, c?: Coverage): { value: string; label: string }[] {
  return (DIVIPOLA[departamento] ?? [])
    .filter((m) => coverageAllows(c, departamento, m))
    .map((m) => ({ value: m, label: COMMON_NAMES[m] ? `${COMMON_NAMES[m]} (${m})` : m }))
    .sort((a, b) => a.label.localeCompare(b.label, "es"));
}

export type OrderInput = {
  nombres: string;
  telefono: string;
  departamento: string;
  municipio: string;
  direccion: string;
  complemento: string;
  producto: string;
  correo: string;
};

export type OrderErrors = Partial<Record<keyof OrderInput, string>>;

const LIMITS: Record<keyof OrderInput, number> = {
  nombres: 120,
  telefono: 20,
  departamento: 60,
  municipio: 80,
  direccion: 160,
  complemento: 120,
  producto: 120,
  correo: 120,
};

export function normalizeOrder(raw: Record<string, unknown>): OrderInput {
  const s = (k: keyof OrderInput) =>
    typeof raw[k] === "string" ? (raw[k] as string).trim().slice(0, LIMITS[k]) : "";
  return {
    nombres: s("nombres"),
    telefono: s("telefono").replace(/[\s-]/g, ""),
    departamento: s("departamento"),
    municipio: s("municipio"),
    direccion: s("direccion"),
    complemento: s("complemento"),
    producto: s("producto"),
    correo: s("correo"),
  };
}

export function validateOrder(o: OrderInput, coverage?: Coverage): OrderErrors {
  const e: OrderErrors = {};
  if (o.nombres.length < 5 || !o.nombres.includes(" ")) e.nombres = "Escribe nombre y apellido";
  // Celular colombiano: 10 dígitos que empiezan por 3, con o sin indicativo 57.
  if (!/^(\+?57)?3\d{9}$/.test(o.telefono)) e.telefono = "Celular de 10 dígitos (ej. 3001234567)";
  const municipios = DIVIPOLA[o.departamento];
  if (!municipios) e.departamento = "Elige el departamento";
  else if (!municipios.includes(o.municipio)) e.municipio = "Elige el municipio";
  else if (!coverageAllows(coverage, o.departamento, o.municipio)) e.municipio = "Por ahora no hacemos envíos a ese municipio";
  if (o.direccion.length < 6) e.direccion = "Indica la dirección";
  if (!o.producto) e.producto = "Falta el producto";
  if (o.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(o.correo)) e.correo = "Correo no válido";
  return e;
}

/** Mensaje de WhatsApp con TODO el pedido, para la tienda (D-36): paquete, variantes, totales y entrega. */
export function orderWhatsappText(code: string, o: OrderInput, q: Quote | number, items: OrderItem[] = [], extra: { upsell?: { name: string; cop: number } | null; totalCop?: number } = {}): string {
  const quote: Quote = typeof q === "number" ? { qty: 1, unitCop: q, subtotalCop: q, discountCop: 0, totalCop: q, label: "1 unidad" } : q;
  const cop = (n: number) => `$ ${n.toLocaleString("es-CO")}`;
  const lines = [`Hola, acabo de hacer un pedido 🛍`, ``, `*Pedido:* ${code}`, `*Producto:* ${o.producto}`];
  lines.push(quote.qty > 1 ? `*Cantidad:* ${quote.label} (${quote.qty} unidades)` : `*Cantidad:* 1 unidad`);
  if (items.some((it) => it.size || it.color)) lines.push(`*Tallas / colores:*`, itemsText(items));
  lines.push(`*Subtotal:* ${cop(quote.subtotalCop)}`);
  if (quote.discountCop > 0) lines.push(`*Descuento:* − ${cop(quote.discountCop)}`);
  if ((quote.extrasCop ?? 0) > 0) lines.push(`*Tallas especiales:* + ${cop(quote.extrasCop!)}`);
  if (extra.upsell) lines.push(`*Adicional:* ${extra.upsell.name} + ${cop(extra.upsell.cop)}`);
  lines.push(`*Total:* ${cop(extra.totalCop ?? quote.totalCop)}`, `*Pago:* contra entrega`, ``);
  lines.push(
    `*Nombre:* ${o.nombres}`,
    `*Celular:* ${o.telefono}`,
    `*Dirección:* ${o.direccion}${o.complemento ? ` (${o.complemento})` : ""}`,
    `*Municipio:* ${o.municipio}, ${o.departamento}`,
  );
  if (o.correo) lines.push(`*Correo:* ${o.correo}`);
  return lines.join("\n");
}

export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
