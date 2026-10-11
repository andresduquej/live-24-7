// Contacto "Avísame del próximo live u ofertas" (D-35). Compartido cliente/servidor.
import type { NotifyAsk } from "./experience.ts";

export type LeadInput = { email: string; whatsapp: string };
export type LeadErrors = Partial<Record<"email" | "whatsapp" | "consent", string>>;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** "300 123 4567" → "573001234567"; "+57 300…" → "573001234567". Devuelve "" si no es un celular colombiano. */
export function normalizeWhatsapp(v: string): string {
  const d = v.replace(/\D/g, "");
  if (/^3\d{9}$/.test(d)) return "57" + d;
  if (/^573\d{9}$/.test(d)) return d;
  return "";
}

export function validateLead(raw: { email?: unknown; whatsapp?: unknown; consent?: unknown }, ask: NotifyAsk) {
  const email = typeof raw.email === "string" ? raw.email.trim().toLowerCase().slice(0, 254) : "";
  const wRaw = typeof raw.whatsapp === "string" ? raw.whatsapp.slice(0, 30) : "";
  const whatsapp = wRaw.trim() ? normalizeWhatsapp(wRaw) : "";
  const errors: LeadErrors = {};
  if (email && !EMAIL.test(email)) errors.email = "Correo no válido";
  if (wRaw.trim() && !whatsapp) errors.whatsapp = "Celular de 10 dígitos que empiece por 3";
  if (ask === "email" && !email) errors.email ??= "Escribe tu correo";
  if (ask === "whatsapp" && !wRaw.trim()) errors.whatsapp ??= "Escribe tu WhatsApp";
  if (ask === "both" && !email && !wRaw.trim()) errors.whatsapp = "Escribe tu WhatsApp o tu correo";
  if (raw.consent !== true) errors.consent = "Debes autorizar el uso de tus datos";
  return {
    errors,
    lead: { email: ask === "whatsapp" ? null : email || null, whatsapp: ask === "email" ? null : whatsapp || null },
  };
}
