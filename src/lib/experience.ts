// Configuración de la experiencia tipo live por campaña (D-33, D-34, D-35). Compartido cliente/servidor.
// Lo que llega de la base o del editor se NORMALIZA siempre: valores por defecto, límites de longitud,
// sin caracteres de control y URLs solo https.

export const CTA_ACTIONS = ["form", "url", "whatsapp"] as const;
export type CtaAction = (typeof CTA_ACTIONS)[number];
export const NOTIFY_ASK = ["email", "whatsapp", "both"] as const;
export type NotifyAsk = (typeof NOTIFY_ASK)[number];

export type Experience = {
  /** Nombre genérico de quien ve. "#" se reemplaza por un número de 3 dígitos. */
  viewerName: string;
  /** Quién saluda en nombre de la tienda. Vacío = nombre de la marca. */
  hostName: string;
  /** Saludo automático al entrar. {usuario} = nombre del visitante. Vacío = sin saludo. */
  greeting: string;
  joins: { enabled: boolean; everySec: number; text: string; greet: boolean };
  chat: { enabled: boolean; placeholder: string };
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
};

export const DEFAULT_CONSENT =
  "Autorizo a la tienda a usar mis datos para avisarme de próximos lives y ofertas, según la Ley 1581 de 2012. Puedo pedir que me borren cuando quiera.";

export function defaultExperience(): Experience {
  return {
    viewerName: "Usuario #",
    hostName: "",
    greeting: "¡Hola {usuario}! Bienvenid@ al live 💕",
    joins: { enabled: true, everySec: 12, text: "{usuario} se unió", greet: true },
    chat: { enabled: true, placeholder: "Escribe algo…" },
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
    chat: { enabled: bool(ch.enabled, d.chat.enabled), placeholder: text(ch.placeholder, d.chat.placeholder, 40) || d.chat.placeholder },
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
  };
}

/** Errores para el editor: URLs escritas que no son https válidas (la normalización las vaciaría). */
export function validateExperience(raw: unknown): Record<string, string> {
  const e: Record<string, string> = {};
  const r = obj(raw), end = obj(r.end), cta = obj(r.cta);
  const check = (key: string, v: unknown) => {
    if (typeof v === "string" && v.trim() && !safeUrl(v))
      e[key] = v.trim().length > 500 ? "Enlace demasiado largo (máximo 500 caracteres)" : "Debe ser una dirección https:// completa";
  };
  check("ctaUrl", cta.url);
  check("storeUrl", end.storeUrl);
  check("visitUrl", end.visitUrl);
  if (cta.action === "url" && !safeUrl(cta.url)) e.ctaUrl ??= "El botón abre un enlace: escribe la dirección https://";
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
