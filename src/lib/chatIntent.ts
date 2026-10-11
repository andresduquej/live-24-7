// Chat del live (D-52): detecta teléfono, correo e intención en lo que escribe el visitante.
// Compartido cliente/servidor; el servidor es quien decide.

export const INTENTS = ["compra", "precio", "talla", "envio", "pago", "contacto", "otro"] as const;
export type Intent = (typeof INTENTS)[number];
export const INTENT_LABEL: Record<Intent, string> = {
  compra: "🛒 Quiere comprar", precio: "💲 Pregunta precio", talla: "📏 Pregunta talla", envio: "🚚 Pregunta envío",
  pago: "💳 Pregunta pago", contacto: "📲 Dejó contacto", otro: "💬 Otro",
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Celular colombiano en el texto (300 123 4567, 300-123-4567, +57 3001234567…) → 573XXXXXXXXX. */
export function findPhone(text: string): string | null {
  const re = /(?:\+?\s*57[\s.-]*)?(3\d{2})[\s.-]*(\d{3})[\s.-]*(\d{2})[\s.-]*(\d{2})(?!\d)/g;
  for (const m of text.matchAll(re)) {
    const before = text[(m.index ?? 0) - 1];
    if (before && /\d/.test(before)) continue; // parte de un número más largo
    return `57${m[1]}${m[2]}${m[3]}${m[4]}`;
  }
  return null;
}

export function findEmail(text: string): string | null {
  const m = /[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[a-z]{2,}/i.exec(text);
  return m && m[0].length <= 254 ? m[0].toLowerCase() : null;
}

const RULES: [Intent, RegExp][] = [
  ["compra", /\b(lo quiero|la quiero|los quiero|las quiero|quiero (una|uno|dos|tres|\d)|me (la|lo) llevo|comprar|compro|pedido|pedir|separ(o|a|ar|ame)|apart(o|a|ar)|como (la|lo) (pido|compro)|me interesa|yo quiero|para mi)\b/],
  ["precio", /\b(precio|cuanto|valor|vale|cuesta|costo|precios)\b/],
  ["talla", /\b(talla|tallas|medida|xxl|xl|sm|lxl|s\/m|l\/xl|horma|me queda|tienen en)\b/],
  ["envio", /\b(envio|envios|envian|domicilio|llega|llegan|despacho|ciudad|bogota|medellin|cali|barranquilla|cuanto demora|demora)\b/],
  ["pago", /\b(contra ?entrega|pago|pagar|nequi|daviplata|transferencia|tarjeta|efectivo)\b/],
  ["contacto", /\b(whatsapp|wasap|escribeme|escribanme|llamame|mi numero|mi cel|celular|contactame)\b/],
];

/** Intención principal: la compra gana; si dejó teléfono o correo y no hay otra, «contacto». */
export function detectIntent(text: string, hasContact: boolean): Intent {
  const t = norm(text);
  for (const [intent, re] of RULES) if (re.test(t)) return intent;
  return hasContact ? "contacto" : "otro";
}

export function analyzeChat(text: string) {
  const phone = findPhone(text);
  const email = findEmail(text);
  return { phone, email, intent: detectIntent(text, Boolean(phone || email)) };
}

/** 573001234567 → «300 •••• 567» (para mostrar sin exponer el número completo). */
export const maskPhone = (p: string) => `${p.slice(2, 5)} •••• ${p.slice(-3)}`;
