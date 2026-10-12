// Configuración de la experiencia tipo live por campaña (D-33, D-34, D-35). Compartido cliente/servidor.
// Lo que llega de la base o del editor se NORMALIZA siempre: valores por defecto, límites de longitud,
// sin caracteres de control y URLs solo https.
import { departamentosFor, normalizeCoverage, type Coverage } from "./order.ts";

export const CTA_ACTIONS = ["form", "url", "whatsapp"] as const;
export type CtaAction = (typeof CTA_ACTIONS)[number];
export const NOTIFY_ASK = ["email", "whatsapp", "both"] as const;
export type NotifyAsk = (typeof NOTIFY_ASK)[number];

/** A «Por pasos»: oferta → datos → (upsell) → página de gracias.
 *  B «Compacto»: oferta y datos juntos → (upsell) → gracias en ventana emergente. */
export const FORM_FLOWS = ["steps", "compact"] as const;
export type FormFlow = (typeof FORM_FLOWS)[number];

export type FormColors = { primary: string; primaryText: string; background: string; text: string; accent: string };
export const TEMPLATES = {
  live: { label: "Live", font: "poppins", radius: 16, colors: { primary: "#ff2d55", primaryText: "#ffffff", background: "#ffffff", text: "#16161d", accent: "#ffb800" } },
  boutique: { label: "Boutique", font: "playfair", radius: 6, colors: { primary: "#1c1c1c", primaryText: "#ffffff", background: "#fbf7f2", text: "#1c1c1c", accent: "#b08d57" } },
  fresh: { label: "Fresca", font: "nunito", radius: 22, colors: { primary: "#0a7d4f", primaryText: "#ffffff", background: "#f6fbf8", text: "#13261d", accent: "#ff8a00" } },
  night: { label: "Noche", font: "montserrat", radius: 14, colors: { primary: "#ffd60a", primaryText: "#141414", background: "#141418", text: "#f4f4f6", accent: "#ff4d6d" } },
  baby: { label: "Bebés", font: "nunito", radius: 24, colors: { primary: "#5b8def", primaryText: "#ffffff", background: "#f7faff", text: "#24324d", accent: "#ff9ec4" } },
} as const satisfies Record<string, { label: string; font: string; radius: number; colors: FormColors }>;
export type TemplateKey = keyof typeof TEMPLATES;
export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as TemplateKey[];

export type Upsell = {
  enabled: boolean;
  title: string;
  productName: string;
  description: string;
  imageUrl: string;
  regularCop: number;
  offerCop: number;
  acceptLabel: string;
  declineLabel: string;
  /** Cuenta regresiva en minutos (0 = sin cuenta regresiva). */
  timerMinutes: number;
  /** SKU del producto en la tienda (marcas integradas). */
  sku: string;
};
export const FONTS = ["system", "inter", "poppins", "montserrat", "nunito", "playfair"] as const;
export type FontKey = (typeof FONTS)[number];
export const FONT_LABEL: Record<FontKey, string> = {
  system: "Sistema (la del celular)", inter: "Inter", poppins: "Poppins", montserrat: "Montserrat", nunito: "Nunito", playfair: "Playfair Display",
};
export const FIELD_KEYS = ["nombres", "telefono", "departamento", "municipio", "direccion", "complemento", "correo"] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];
/** Campos que se pueden ocultar (los demás son necesarios para el contra entrega). */
export const OPTIONAL_FIELDS: FieldKey[] = ["complemento", "correo"];

export type FormDesign = {
  flow: FormFlow;
  template: TemplateKey;
  font: FontKey;
  colors: FormColors;
  productImage: string;
  /** Sellos de confianza bajo el botón (vacío = sin sellos). */
  trust: string;
  radius: number;
  title: string;
  offerTitle: string;
  continueLabel: string;
  submitLabel: string;
  fields: Record<FieldKey, { label: string; show: boolean }>;
  /** Autorización de datos del pedido (Ley 1581). {marca} = nombre de la marca. */
  consent: string;
  policyUrl: string;
  /** Zonas de envío: departamentos/municipios que NO aparecen en el formulario (D-55). */
  coverage: Coverage;
  thanks: { title: string; message: string; whatsappLabel: string; showWhatsapp: boolean };
  upsell: Upsell;
  /** Solo en memoria: versión de la política de la tienda que se muestra (marcas integradas, A10-08). */
  policyVersion?: string;
};

/** IDs públicos de píxeles (los tokens de servidor van en ~/.config/live247, nunca aquí). */
/** Cuenta regresiva (D-60). mode «reinicia»: al llegar a cero vuelve a empezar y el precio no cambia.
 *  mode «precio»: el precio del live vale mientras corre la cuenta; al llegar a cero cada unidad pasa a afterPriceCop
 *  (lo hace cumplir el servidor con un permiso firmado por visitante). */
export const FLASH_MODES = ["reinicia", "precio"] as const;
export type Flash = { enabled: boolean; startAt: number; minutes: number; text: string; mode: (typeof FLASH_MODES)[number]; afterPriceCop: number; endedText: string };

export type Showcase = { images: string[]; compareAtCop: number; badge: string; card: boolean; cardAt: number; buyLabel: string };
export const SHOWCASE_MAX_IMAGES = 6;

export type Pixels = { meta: string; tiktok: string; ga4: string; adsConversion: string };
export const PIXEL_RE: Record<keyof Pixels, RegExp> = {
  meta: /^\d{10,20}$/,
  tiktok: /^[A-Z0-9]{10,30}$/,
  ga4: /^G-[A-Z0-9]{4,15}$/,
  adsConversion: /^AW-\d{6,15}\/[A-Za-z0-9_-]{4,40}$/,
};

export type Experience = {
  /** Nombre genérico de quien ve. "#" se reemplaza por un número de 3 dígitos. */
  viewerName: string;
  /** Quién saluda en nombre de la tienda. Vacío = nombre de la marca. */
  hostName: string;
  /** Saludo automático al entrar. {usuario} = nombre del visitante. Vacío = sin saludo. */
  greeting: string;
  joins: { enabled: boolean; everySec: number; text: string; greet: boolean };
  /** Contador simulado de personas viendo (D-47): número aleatorio que se mueve dentro del rango. */
  audience: { enabled: boolean; min: number; max: number };
  /** Corazones (D-51): botón ❤ abajo a la derecha y corazones simulados flotando. */
  hearts: { enabled: boolean; simulate: boolean };
  /** Botón de WhatsApp en la barra del live (D-51). phone vacío = WhatsApp de la marca. {producto} y {marca} se reemplazan. */
  waButton: { enabled: boolean; phone: string; message: string };
  /** Seguimiento desde el chat (D-52): si el visitante deja su WhatsApp, se le pide autorización y Botcake le
   *  escribe después con su enlace personal. flows: id del flujo de Botcake por intención (0 = el general). */
  followUp: {
    enabled: boolean;
    ask: string;
    consent: string;
    reply: string;
    delayMinutes: number;
    flowId: number;
    flows: Partial<Record<"compra" | "precio" | "talla" | "envio" | "pago" | "contacto" | "otro", number>>;
  };
  chat: { enabled: boolean; placeholder: string };
  /** Vitrina del producto (P-28): fotos (en la tarjeta y en el pedido), precio antes y tarjeta fijada sobre el live. */
  showcase: Showcase;
  /** Oferta con cuenta regresiva por visitante (P-28). Simulación editable (D-33): no cambia el precio. */
  flash: Flash;
  cta: { label: string; action: CtaAction; url: string };
  end: {
    title: string;
    replayLabel: string;
    storeLabel: string;
    storeUrl: string;
    visitLabel: string;
    visitUrl: string;
    notify: { enabled: boolean; label: string; ask: NotifyAsk; consent: string };
  };
  /** Etiqueta "Repetición" visible sobre el video. */
  replayBadge: boolean;
  form: FormDesign;
  pixels: Pixels;
};

export const DEFAULT_CONSENT =
  "Autorizo a la tienda a usar mis datos para avisarme de próximos lives y ofertas, según la Ley 1581 de 2012. Puedo pedir que me borren cuando quiera.";

export const DEFAULT_ORDER_CONSENT =
  "Autorizo a {marca} a tratar mis datos para gestionar y entregar mi pedido, para contactarme por WhatsApp para confirmarlo y para medir sus anuncios con Meta, TikTok y Google (datos cifrados), según su política de tratamiento de datos (Ley 1581 de 2012).";

/** Texto legal tal como lo guarda la base (A12-01): sin caracteres de control y entre 10 y 700 caracteres; si no cumple, null
 *  (no se corta: cortarlo cambiaría lo que el comprador aceptó). */
export function legalText(t: string): string | null {
  const s = t.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim();
  const n = Array.from(s).length;
  return n >= 10 && n <= 700 ? s : null;
}
/** Huella corta del texto de autorización mostrado (A12-05). FNV-1a: igual en navegador (http incluido) y servidor. */
export function textHash(t: string): string {
  let h = 0x811c9dc5;
  for (const ch of t) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function defaultForm(): FormDesign {
  const t = TEMPLATES.live;
  return {
    flow: "steps",
    template: "live",
    font: t.font,
    colors: { ...t.colors },
    productImage: "",
    trust: "🚚 Envío gratis · 💵 Pagas al recibir · 🔒 Datos protegidos",
    radius: t.radius,
    title: "Completa tu pedido",
    offerTitle: "Elige tu oferta",
    continueLabel: "Continuar →",
    submitLabel: "Confirmar pedido",
    fields: {
      nombres: { label: "Nombres completos", show: true },
      telefono: { label: "Número de celular (WhatsApp)", show: true },
      departamento: { label: "Departamento", show: true },
      municipio: { label: "Municipio", show: true },
      direccion: { label: "Dirección", show: true },
      complemento: { label: "Complemento (apto, barrio…)", show: true },
      correo: { label: "Correo electrónico", show: true },
    },
    consent: DEFAULT_ORDER_CONSENT,
    policyUrl: "",
    coverage: { excluded: [] },
    thanks: {
      title: "¡Gracias por tu pedido! 🎉",
      message: "Tu código es {codigo}. Pagas {total} al recibir. Te contactaremos por WhatsApp para confirmar el envío.",
      whatsappLabel: "Enviar mi pedido por WhatsApp",
      showWhatsapp: true,
    },
    upsell: {
      enabled: false,
      title: "¡Espera! Esta oferta es solo para ti",
      productName: "",
      description: "Agrégalo a tu pedido con un clic. Llega en el mismo envío.",
      imageUrl: "",
      regularCop: 0,
      offerCop: 0,
      acceptLabel: "Sí, agregar a mi pedido",
      declineLabel: "No, gracias",
      timerMinutes: 5,
      sku: "",
    },
  };
}

export const AUDIENCE_DEFAULT = { min: 120, max: 480 };
export const AUDIENCE_LIMIT = 100_000;

/** La autorización del seguimiento debe nombrar a la marca ({marca}) y a WhatsApp (A11-06). */
export const followUpConsentOk = (t: string) => Array.from(t).length >= 40 && /\{marca\}/.test(t) && /whats\s?app/i.test(t);

function normalizeFollowUp(raw: unknown, d: Experience["followUp"]): Experience["followUp"] {
  const f = obj(raw), fl = obj(f.flows);
  const id = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 1e12 ? Number(v) : 0);
  const flows: Experience["followUp"]["flows"] = {};
  for (const k of ["compra", "precio", "talla", "envio", "pago", "contacto", "otro"] as const) if (id(fl[k])) flows[k] = id(fl[k]);
  const delay = Number(f.delayMinutes);
  const consent = text(f.consent, d.consent, 600);
  return {
    enabled: bool(f.enabled, d.enabled),
    ask: text(f.ask, d.ask, 120) || d.ask,
    consent: followUpConsentOk(consent) ? consent : d.consent,
    reply: text(f.reply, d.reply, 120),
    delayMinutes: Number.isInteger(delay) && delay >= 0 && delay <= 1440 ? delay : d.delayMinutes,
    flowId: id(f.flowId),
    flows,
  };
}

/** WhatsApp en formato 57 + 10 dígitos; acepta 3001234567 o +57 300 123 4567. Vacío si no es válido. */
export function waPhone(v: unknown): string {
  if (typeof v !== "string") return "";
  const d = v.replace(/\D/g, "");
  const full = d.length === 10 && d.startsWith("3") ? `57${d}` : d;
  return /^573\d{9}$/.test(full) ? full : "";
}

function normalizeAudience(raw: unknown, d: Experience["audience"]): Experience["audience"] {
  const a = obj(raw);
  const n = (v: unknown) => {
    const x = Number(v);
    return Number.isInteger(x) && x >= 1 && x <= AUDIENCE_LIMIT ? x : null;
  };
  let min = n(a.min) ?? d.min, max = n(a.max) ?? d.max;
  if (min > max) [min, max] = [max, min];
  return { enabled: bool(a.enabled, d.enabled), min, max };
}

export function defaultExperience(): Experience {
  return {
    viewerName: "Usuario #",
    hostName: "",
    greeting: "¡Hola {usuario}! Bienvenid@ al live 💕",
    joins: { enabled: true, everySec: 12, text: "{usuario} se unió", greet: true },
    audience: { enabled: true, min: AUDIENCE_DEFAULT.min, max: AUDIENCE_DEFAULT.max },
    hearts: { enabled: true, simulate: true },
    waButton: { enabled: true, phone: "", message: "Hola {marca}, estoy viendo el live y quiero información sobre {producto}" },
    followUp: {
      enabled: true,
      ask: "¿Te enviamos la oferta del live a tu WhatsApp {telefono}?",
      consent: "Confirmo que este número es mío y autorizo a {marca} a escribirme por WhatsApp con la oferta de este live y a tratar mis datos según su política. Puedo pedir que me borren cuando quiera.",
      reply: "¡Listo {usuario}! Te escribimos al WhatsApp 💕",
      delayMinutes: 20,
      flowId: 0,
      flows: {},
    },
    chat: { enabled: true, placeholder: "Escribe algo…" },
    showcase: { images: [], compareAtCop: 0, badge: "🔥 Oferta del live", card: true, cardAt: 4, buyLabel: "Comprar" },
    flash: { enabled: false, startAt: 20, minutes: 10, text: "⚡ Oferta del live · tiempo en vivo", mode: "reinicia", afterPriceCop: 0, endedText: "La oferta del live terminó" },
    cta: { label: "🛍 Pedir aquí", action: "form", url: "" },
    end: {
      title: "El live terminó",
      replayLabel: "▶ Volver a ver el live",
      storeLabel: "🛍 Ir a la tienda",
      storeUrl: "",
      visitLabel: "📍 Visítanos",
      visitUrl: "",
      notify: { enabled: true, label: "🔔 Avísame del próximo live", ask: "both", consent: DEFAULT_CONSENT },
    },
    replayBadge: false,
    form: defaultForm(),
    pixels: { meta: "", tiktok: "", ga4: "", adsConversion: "" },
  };
}

// Control + formato invisible / dirección del texto (A-008 H-07): mismo criterio que la base.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
function text(v: unknown, fallback: string, max: number): string {
  if (typeof v !== "string") return fallback;
  // Por puntos de código, como length() de Postgres (A-008 H-02): un emoji cuenta 1.
  return Array.from(v.replace(CONTROL, " ").trim()).slice(0, max).join("").trim();
}
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

const int = (v: unknown, min: number, max: number, fb: number) => {
  const n = Number(v);
  return v === "" || v === null || v === undefined || !Number.isFinite(n) ? fb : Math.min(max, Math.max(min, Math.round(n)));
};

function normalizeShowcase(raw: unknown, d: Showcase): Showcase {
  const r = obj(raw);
  const imgs = Array.isArray(r.images) ? r.images.map(safeUrl).filter(Boolean) : [];
  return {
    images: [...new Set(imgs)].slice(0, SHOWCASE_MAX_IMAGES),
    compareAtCop: int(r.compareAtCop, 0, 50_000_000, 0),
    badge: text(r.badge, d.badge, 30),
    card: bool(r.card, d.card),
    cardAt: int(r.cardAt, 0, 3600, d.cardAt),
    buyLabel: text(r.buyLabel, d.buyLabel, 16) || d.buyLabel,
  };
}

function normalizeFlash(raw: unknown, d: Experience["flash"]): Experience["flash"] {
  const r = obj(raw);
  return {
    enabled: bool(r.enabled, d.enabled),
    startAt: int(r.startAt, 0, 3600, d.startAt),
    minutes: int(r.minutes, 1, 120, d.minutes),
    text: text(r.text, d.text, 40) || d.text,
    mode: pick(r.mode, FLASH_MODES, d.mode),
    afterPriceCop: int(r.afterPriceCop, 0, 50_000_000, 0),
    endedText: text(r.endedText, d.endedText, 40) || d.endedText,
  };
}

/** Recargo por unidad cuando terminó la oferta con cuenta regresiva (0 si no aplica). */
export const flashExtraCop = (f: Flash, priceCop: number) =>
  f.enabled && f.mode === "precio" && f.afterPriceCop > priceCop ? f.afterPriceCop - priceCop : 0;

/** Segundos que faltan en el modo «reinicia»: la cuenta vuelve a empezar al llegar a cero. */
export function flashLoopLeft(minutes: number, startedAtMs: number, now = Date.now()): number {
  const period = minutes * 60;
  const el = Math.max(0, Math.floor((now - startedAtMs) / 1000));
  return period - (el % period);
}

/** Segundos restantes de la oferta para un visitante que la vio empezar en startedAtMs (null = terminó). */
export function flashLeft(minutes: number, startedAtMs: number, now = Date.now()): number | null {
  const left = Math.ceil((startedAtMs + minutes * 60_000 - now) / 1000);
  return left > 0 ? left : null;
}

/** URL https válida o "". */
export function safeUrl(v: unknown): string {
  if (typeof v !== "string" || !v.trim()) return "";
  try {
    const u = new URL(v.trim());
    const s = u.toString();
    // Más de 500 caracteres: se rechaza, no se corta (A-008 H-08).
    return u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password && s.length <= 500 ? s : "";
  } catch {
    return "";
  }
}

export function normalizeExperience(raw: unknown): Experience {
  const d = defaultExperience();
  const r = obj(raw);
  const j = obj(r.joins), ch = obj(r.chat), cta = obj(r.cta), end = obj(r.end), n = obj(end.notify);
  const every = Number(j.everySec);
  return {
    viewerName: text(r.viewerName, d.viewerName, 30) || d.viewerName,
    hostName: text(r.hostName, d.hostName, 40),
    greeting: text(r.greeting, d.greeting, 160),
    joins: {
      enabled: bool(j.enabled, d.joins.enabled),
      everySec: Number.isFinite(every) ? Math.min(120, Math.max(3, Math.round(every))) : d.joins.everySec,
      text: text(j.text, d.joins.text, 80) || d.joins.text,
      greet: bool(j.greet, d.joins.greet),
    },
    audience: normalizeAudience(r.audience, d.audience),
    hearts: { enabled: bool(obj(r.hearts).enabled, d.hearts.enabled), simulate: bool(obj(r.hearts).simulate, d.hearts.simulate) },
    followUp: normalizeFollowUp(r.followUp, d.followUp),
    waButton: {
      enabled: bool(obj(r.waButton).enabled, d.waButton.enabled),
      phone: waPhone(obj(r.waButton).phone),
      message: text(obj(r.waButton).message, d.waButton.message, 300) || d.waButton.message,
    },
    chat: { enabled: bool(ch.enabled, d.chat.enabled), placeholder: text(ch.placeholder, d.chat.placeholder, 40) || d.chat.placeholder },
    showcase: normalizeShowcase(r.showcase, d.showcase),
    flash: normalizeFlash(r.flash, d.flash),
    cta: { label: text(cta.label, d.cta.label, 30) || d.cta.label, action: pick(cta.action, CTA_ACTIONS, d.cta.action), url: safeUrl(cta.url) },
    end: {
      title: text(end.title, d.end.title, 60) || d.end.title,
      replayLabel: text(end.replayLabel, d.end.replayLabel, 40) || d.end.replayLabel,
      storeLabel: text(end.storeLabel, d.end.storeLabel, 40) || d.end.storeLabel,
      storeUrl: safeUrl(end.storeUrl),
      visitLabel: text(end.visitLabel, d.end.visitLabel, 40) || d.end.visitLabel,
      visitUrl: safeUrl(end.visitUrl),
      notify: {
        enabled: bool(n.enabled, d.end.notify.enabled),
        label: text(n.label, d.end.notify.label, 40) || d.end.notify.label,
        ask: pick(n.ask, NOTIFY_ASK, d.end.notify.ask),
        consent: Array.from(text(n.consent, d.end.notify.consent, 600)).length >= 10 ? text(n.consent, d.end.notify.consent, 600) : d.end.notify.consent,
      },
    },
    replayBadge: bool(r.replayBadge, d.replayBadge),
    form: normalizeForm(r.form),
    pixels: normalizePixels(r.pixels),
  };
}

export function normalizePixels(raw: unknown): Pixels {
  const r = obj(raw);
  const one = (k: keyof Pixels) => {
    const v = typeof r[k] === "string" ? (r[k] as string).trim() : "";
    const val = k === "tiktok" || k === "ga4" ? v.toUpperCase() : v;
    return PIXEL_RE[k].test(val) ? val : "";
  };
  return { meta: one("meta"), tiktok: one("tiktok"), ga4: one("ga4"), adsConversion: one("adsConversion") };
}

const HEX = /^#[0-9a-f]{6}$/i;
const color = (v: unknown, fallback: string) => (typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : fallback);

export function normalizeForm(raw: unknown): FormDesign {
  const d = defaultForm();
  const r = obj(raw), c = obj(r.colors), f = obj(r.fields), t = obj(r.thanks);
  const radius = Number(r.radius);
  const fields = {} as FormDesign["fields"];
  for (const k of FIELD_KEYS) {
    const x = obj(f[k]);
    fields[k] = {
      label: text(x.label, d.fields[k].label, 60) || d.fields[k].label,
      show: OPTIONAL_FIELDS.includes(k) ? bool(x.show, true) : true,
    };
  }
  const consent = text(r.consent, d.consent, 600);
  const u = obj(r.upsell);
  const num = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= min && n <= max ? n : fb;
  };
  const regular = num(u.regularCop, 0, 50_000_000, 0);
  const offer = num(u.offerCop, 0, 50_000_000, 0);
  // Compatibilidad: layout two/one de la versión anterior.
  const legacy = r.layout === "one" ? "compact" : r.layout === "two" ? "steps" : undefined;
  return {
    flow: pick(r.flow ?? legacy, FORM_FLOWS, d.flow),
    template: pick(r.template, TEMPLATE_KEYS, d.template),
    font: pick(r.font, FONTS, d.font),
    colors: {
      primary: color(c.primary, d.colors.primary),
      primaryText: color(c.primaryText, d.colors.primaryText),
      background: color(c.background, d.colors.background),
      text: color(c.text, d.colors.text),
      accent: color(c.accent, d.colors.accent),
    },
    productImage: safeUrl(r.productImage),
    trust: text(r.trust, d.trust, 120),
    radius: Number.isFinite(radius) ? Math.min(28, Math.max(0, Math.round(radius))) : d.radius,
    title: text(r.title, d.title, 60) || d.title,
    offerTitle: text(r.offerTitle, d.offerTitle, 60) || d.offerTitle,
    continueLabel: text(r.continueLabel, d.continueLabel, 30) || d.continueLabel,
    submitLabel: text(r.submitLabel, d.submitLabel, 40) || d.submitLabel,
    fields,
    consent: Array.from(consent).length >= 10 ? consent : d.consent,
    policyUrl: safeUrl(r.policyUrl),
    coverage: normalizeCoverage(r.coverage),
    thanks: {
      title: text(t.title, d.thanks.title, 80) || d.thanks.title,
      message: text(t.message, d.thanks.message, 300) || d.thanks.message,
      whatsappLabel: text(t.whatsappLabel, d.thanks.whatsappLabel, 40) || d.thanks.whatsappLabel,
      showWhatsapp: bool(t.showWhatsapp, d.thanks.showWhatsapp),
    },
    upsell: {
      // Solo se activa si está completo y es una oferta real (precio de oferta menor o igual al normal).
      enabled: bool(u.enabled, false) && Array.from(text(u.productName, "", 120)).length >= 2 && offer > 0 && (regular === 0 || offer <= regular),
      title: text(u.title, d.upsell.title, 80) || d.upsell.title,
      productName: text(u.productName, "", 120),
      description: text(u.description, d.upsell.description, 200),
      imageUrl: safeUrl(u.imageUrl),
      regularCop: regular,
      offerCop: offer,
      acceptLabel: text(u.acceptLabel, d.upsell.acceptLabel, 40) || d.upsell.acceptLabel,
      declineLabel: text(u.declineLabel, d.upsell.declineLabel, 40) || d.upsell.declineLabel,
      timerMinutes: num(u.timerMinutes, 0, 15, d.upsell.timerMinutes),
      sku: typeof u.sku === "string" && /^[A-Za-z0-9._-]{1,60}$/.test(u.sku.trim()) ? u.sku.trim() : "",
    },
  };
}

/** Contraste mínimo legible entre dos colores (WCAG ~3:1 para botones grandes). */
export function contrast(a: string, b: string): number {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Errores para el editor: URLs escritas que no son https válidas (la normalización las vaciaría). */
export function validateExperience(raw: unknown): Record<string, string> {
  const e: Record<string, string> = {};
  const r = obj(raw), end = obj(r.end), cta = obj(r.cta), au = obj(r.audience);
  const fu = obj(r.followUp);
  if (typeof fu.consent === "string" && fu.consent.trim() && !followUpConsentOk(fu.consent.trim()))
    e.followUp = "Autorización del seguimiento: debe nombrar a {marca} y a WhatsApp (mínimo 40 caracteres)";
  const wb = obj(r.waButton);
  if (typeof wb.phone === "string" && wb.phone.trim() && !waPhone(wb.phone)) e.waButton = "WhatsApp: escribe un celular colombiano (300 123 4567)";
  if (au.min !== undefined || au.max !== undefined) {
    const mn = Number(au.min), mx = Number(au.max);
    if (!Number.isInteger(mn) || !Number.isInteger(mx) || mn < 1 || mx > AUDIENCE_LIMIT) e.audience = `Espectadores: números enteros entre 1 y ${AUDIENCE_LIMIT.toLocaleString("es-CO")}`;
    else if (mn > mx) e.audience = "Espectadores: el mínimo no puede ser mayor que el máximo";
  }
  const check = (key: string, v: unknown) => {
    if (typeof v === "string" && v.trim() && !safeUrl(v))
      e[key] = v.trim().length > 500 ? "Enlace demasiado largo (máximo 500 caracteres)" : "Debe ser una dirección https:// completa";
  };
  check("ctaUrl", cta.url);
  const sc = obj(r.showcase);
  if (Array.isArray(sc.images)) {
    if (sc.images.length > SHOWCASE_MAX_IMAGES) e.showcase = `Fotos: máximo ${SHOWCASE_MAX_IMAGES}`;
    else if (sc.images.some((u) => typeof u === "string" && u.trim() && !safeUrl(u))) e.showcase = "Fotos: cada una debe ser una dirección https:// completa";
  }
  check("storeUrl", end.storeUrl);
  check("visitUrl", end.visitUrl);
  if (cta.action === "url" && !safeUrl(cta.url)) e.ctaUrl ??= "El botón abre un enlace: escribe la dirección https://";
  const px = obj(r.pixels);
  for (const k of Object.keys(PIXEL_RE) as (keyof Pixels)[]) {
    const v = typeof px[k] === "string" ? (px[k] as string).trim() : "";
    if (v && !normalizePixels({ [k]: v })[k]) e.pixels = `ID de ${({ meta: "Meta", tiktok: "TikTok", ga4: "Google Analytics", adsConversion: "Google Ads" } as const)[k]} no válido`;
  }
  const fm = obj(r.form), fc = obj(fm.colors), up = obj(fm.upsell);
  check("policyUrl", fm.policyUrl);
  // Con el nombre de marca más largo (60), el texto debe seguir cabiendo en la base (A12-01).
  if (typeof fm.consent === "string" && fm.consent.trim() && !legalText(fm.consent.replaceAll("{marca}", "M".repeat(80))))
    e.consent = "Autorización: máximo 700 caracteres ya con el nombre de la marca (hasta 80)";
  if (fm.coverage !== undefined && departamentosFor(normalizeCoverage(fm.coverage)).length === 0) e.coverage = "Zonas de envío: deja al menos un municipio habilitado";
  check("productImage", fm.productImage);
  check("upsellImage", up.imageUrl);
  if (up.enabled === true) {
    const name = typeof up.productName === "string" ? up.productName.trim() : "";
    const offer = Number(up.offerCop), regular = Number(up.regularCop || 0);
    if (name.length < 2) e.upsell = "Upsell: escribe el nombre del producto";
    else if (!Number.isInteger(offer) || offer <= 0) e.upsell = "Upsell: precio de oferta no válido";
    else if (regular && offer > regular) e.upsell = "Upsell: la oferta no puede costar más que el precio normal";
  }
  for (const k of ["primary", "primaryText", "background", "text", "accent"]) {
    const v = fc[k];
    if (typeof v === "string" && v.trim() && !HEX.test(v.trim())) e.formColors = "Colores en formato #RRGGBB";
  }
  const nf = normalizeForm(fm);
  if (!e.formColors && contrast(nf.colors.primary, nf.colors.primaryText) < 3) e.formColors = "El texto del botón casi no se lee sobre su color";
  else if (!e.formColors && contrast(nf.colors.background, nf.colors.text) < 4.5) e.formColors = "El texto casi no se lee sobre el fondo";
  const n = obj(end.notify);
  if (typeof n.consent === "string" && n.consent.trim() && Array.from(text(n.consent, "", 600)).length < 10)
    e.consent = "El texto de autorización debe tener al menos 10 caracteres";
  return e;
}

/** Nombre del espectador: "#" → número. */
export function viewerName(template: string, n: number): string {
  return template.includes("#") ? template.replace("#", String(n)) : `${template} ${n}`;
}

export function fill(template: string, usuario: string): string {
  return template.replaceAll("{usuario}", usuario);
}
