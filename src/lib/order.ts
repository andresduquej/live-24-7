// Validación del formulario de pedido (D-17). Se usa en el navegador y en el servidor.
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

/** Municipios de un departamento como {valor oficial, etiqueta común}, ordenados por la etiqueta. */
export function municipioOptions(departamento: string): { value: string; label: string }[] {
  return (DIVIPOLA[departamento] ?? [])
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

export function validateOrder(o: OrderInput): OrderErrors {
  const e: OrderErrors = {};
  if (o.nombres.length < 5 || !o.nombres.includes(" ")) e.nombres = "Escribe nombre y apellido";
  // Celular colombiano: 10 dígitos que empiezan por 3, con o sin indicativo 57.
  if (!/^(\+?57)?3\d{9}$/.test(o.telefono)) e.telefono = "Celular de 10 dígitos (ej. 3001234567)";
  const municipios = DIVIPOLA[o.departamento];
  if (!municipios) e.departamento = "Elige el departamento";
  else if (!municipios.includes(o.municipio)) e.municipio = "Elige el municipio";
  if (o.direccion.length < 6) e.direccion = "Indica la dirección";
  if (!o.producto) e.producto = "Falta el producto";
  if (o.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(o.correo)) e.correo = "Correo no válido";
  return e;
}

/** Mensaje de WhatsApp con TODO el pedido, para la tienda (pedido de Andrés 2026-10-11). */
export function orderWhatsappText(code: string, o: OrderInput, priceCop: number): string {
  const lines = [
    `Hola, acabo de hacer un pedido 🛍`,
    ``,
    `*Pedido:* ${code}`,
    `*Producto:* ${o.producto}`,
    `*Precio:* $ ${priceCop.toLocaleString("es-CO")}`,
    `*Pago:* contra entrega`,
    ``,
    `*Nombre:* ${o.nombres}`,
    `*Celular:* ${o.telefono}`,
    `*Dirección:* ${o.direccion}${o.complemento ? ` (${o.complemento})` : ""}`,
    `*Municipio:* ${o.municipio}, ${o.departamento}`,
  ];
  if (o.correo) lines.push(`*Correo:* ${o.correo}`);
  return lines.join("\n");
}

export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
