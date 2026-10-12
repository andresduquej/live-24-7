// Borrador de campaña del editor: tipos, validación y formato de comentarios. Compartido cliente/servidor.
import { defaultExperience, validateExperience, type Experience } from "./experience.ts";
import { emptyOptions, validateOptions, type ProductOptions } from "./pricing.ts";

export const CAMPAIGN_STATUSES = ["draft", "published", "paused"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export type DraftComment = { t: number; name: string; text: string; viewer?: boolean };

export type CampaignDraft = {
  id?: string;
  brand: { id?: string; name: string; whatsapp: string };
  product: { id?: string; name: string; description: string; priceCop: number; active: boolean; options: ProductOptions };
  slug: string;
  internalName: string;
  muxPlaybackId: string;
  videoSrc: string;
  youtubeId: string;
  posterUrl: string;
  startSeconds: number;
  showForm: boolean;
  showWhatsapp: boolean;
  status: CampaignStatus;
  comments: DraftComment[];
  experience: Experience;
};

export type CampaignSummary = {
  id: string;
  slug: string;
  internalName: string;
  brand: string;
  brandId: string;
  product: string;
  priceCop: number;
  status: CampaignStatus;
};

export type DraftErrors = Partial<Record<string, string>>;

// Solo orígenes permitidos por la CSP (next.config.ts): otra URL no cargaría en el navegador.
const VIDEO_HOSTS = ["stream.mux.com", "test-streams.mux.dev"];
const IMAGE_HOSTS = ["image.mux.com"];
function allowedUrl(u: string, hosts: string[]): boolean {
  try {
    const x = new URL(u);
    return x.protocol === "https:" && hosts.includes(x.hostname);
  } catch {
    return false;
  }
}

export const MAX_SECONDS = 86_400;
export const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** Acepta el ID o cualquier enlace de YouTube (youtu.be, watch?v=, shorts, live, embed). */
export function parseYouTubeId(input: string): string {
  const s = input.trim();
  if (YT_ID.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(www\.|m\.)/, "");
    let id = "";
    if (host === "youtu.be") id = u.pathname.slice(1, 12);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|live|embed)\/([^/?#]+)/)?.[1] ?? "";
    }
    return YT_ID.test(id) ? id : s;
  } catch {
    return s;
  }
}
// Mismo criterio que [[:cntrl:]] de Postgres (incluye C1, p. ej. U+0085).
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

export function emptyDraft(): CampaignDraft {
  return {
    brand: { name: "", whatsapp: "" },
    product: { name: "", description: "", priceCop: 0, active: true, options: emptyOptions() },
    slug: "",
    internalName: "",
    muxPlaybackId: "",
    videoSrc: "",
    youtubeId: "",
    posterUrl: "",
    startSeconds: 0,
    showForm: true,
    showWhatsapp: true,
    status: "draft",
    comments: [],
    experience: defaultExperience(),
  };
}

/** "1:05" → 65 · "45" → 45 · "1:02:03" → 3723. Devuelve null si no es válido. */
export function parseTime(s: string): number | null {
  if (!/^\d{1,3}(:\d{1,2}){0,2}$/.test(s)) return null;
  const parts = s.split(":").map(Number);
  if (parts.slice(1).some((p) => p > 59)) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

export function formatTime(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Una línea por comentario: "m:ss Nombre: texto". "@Nombre" = espectador simulado ("#" = número al azar). */
export function parseComments(text: string): { comments: DraftComment[]; errors: string[] } {
  const comments: DraftComment[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = /^(\S+)\s+([^:]{1,40}):\s*(.+)$/.exec(line);
    const t = m ? parseTime(m[1]) : null;
    if (!m || t === null) {
      errors.push(`Línea ${i + 1}: usa el formato "0:12 Nombre: texto"`);
      return;
    }
    const textPart = m[3].trim();
    if (t > MAX_SECONDS) {
      errors.push(`Línea ${i + 1}: el tiempo máximo es 24:00:00`);
      return;
    }
    if (textPart.length > 200) {
      errors.push(`Línea ${i + 1}: máximo 200 caracteres`);
      return;
    }
    const rawName = m[2].trim();
    const viewer = rawName.startsWith("@");
    const name = viewer ? rawName.slice(1).trim() : rawName;
    if (!name) {
      errors.push(`Línea ${i + 1}: falta el nombre después de @`);
      return;
    }
    comments.push(viewer ? { t, name, text: textPart, viewer } : { t, name, text: textPart });
  });
  comments.sort((a, b) => a.t - b.t);
  return { comments, errors };
}

export function formatComments(comments: DraftComment[]): string {
  return [...comments].sort((a, b) => a.t - b.t).map((c) => `${formatTime(c.t)} ${c.viewer ? "@" : ""}${c.name}: ${c.text}`).join("\n");
}

export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Mismas reglas que las restricciones de la base de datos, con mensajes claros. */
export function validateDraft(d: CampaignDraft): DraftErrors {
  const e: DraftErrors = {};
  const len = (s: string, a: number, b: number) => s.length >= a && s.length <= b;
  if (!len(d.brand.name.trim(), 2, 80)) e.brandName = "Nombre de marca entre 2 y 80 caracteres";
  if (d.brand.whatsapp && !/^57\d{10}$/.test(d.brand.whatsapp)) e.brandWhatsapp = "WhatsApp: 57 + 10 dígitos, sin espacios";
  if (!len(d.product.name.trim(), 2, 120)) e.productName = "Nombre de producto entre 2 y 120 caracteres";
  if (d.product.description.length > 2000) e.productDescription = "Máximo 2.000 caracteres";
  if (!Number.isInteger(d.product.priceCop) || d.product.priceCop <= 0 || d.product.priceCop > 100_000_000)
    e.productPrice = "Precio en pesos, número entero mayor que 0";
  if (!/^[a-z0-9-]{3,60}$/.test(d.slug)) e.slug = "Enlace: 3 a 60 letras minúsculas, números o guiones";
  if (!len(d.internalName.trim(), 1, 120)) e.internalName = "Ponle un nombre interno";
  if (d.muxPlaybackId && !/^[A-Za-z0-9]{10,80}$/.test(d.muxPlaybackId)) e.muxPlaybackId = "Playback ID de Mux no válido";
  if (d.videoSrc && !allowedUrl(d.videoSrc, VIDEO_HOSTS)) e.videoSrc = "Solo URLs https de Mux (stream.mux.com)";
  if (d.youtubeId && !YT_ID.test(d.youtubeId)) e.youtubeId = "ID o enlace de YouTube no válido";
  if ([d.muxPlaybackId, d.videoSrc, d.youtubeId].filter(Boolean).length > 1) e.youtubeId = "Usa una sola fuente de video";
  if (!d.muxPlaybackId && !d.videoSrc && !d.youtubeId) e.muxPlaybackId = "Falta el video: Mux, URL o YouTube";
  if (d.posterUrl && !allowedUrl(d.posterUrl, IMAGE_HOSTS)) e.posterUrl = "Solo imágenes https de Mux (image.mux.com)";
  if (!Number.isInteger(d.startSeconds) || d.startSeconds < 0 || d.startSeconds > MAX_SECONDS) e.startSeconds = "Segundo de inicio no válido";
  if (!CAMPAIGN_STATUSES.includes(d.status)) e.status = "Estado no válido";
  if (d.comments.length > 300) e.comments = "Máximo 300 comentarios";
  else if (
    d.comments.some(
      (c) =>
        !Number.isInteger(c.t) || c.t < 0 || c.t > MAX_SECONDS ||
        !c.name.trim() || c.name.length > 40 || CONTROL.test(c.name) ||
        !c.text.trim() || c.text.length > 200 || CONTROL.test(c.text),
    )
  )
    e.comments = "Hay comentarios incompletos o con caracteres no válidos";
  if ([d.brand.name, d.product.name, d.internalName, d.slug].some((x) => CONTROL.test(x))) e.internalName = "Hay caracteres no válidos";
  if (d.status === "published" && !d.showForm && !d.showWhatsapp) e.showForm = "Activa el formulario o WhatsApp";
  if (d.showWhatsapp && !d.brand.whatsapp) e.brandWhatsapp = "Falta el WhatsApp de la marca";
  Object.assign(e, validateExperience(d.experience));
  const optErr = d.product.options ? validateOptions(d.product.options, d.product.priceCop) : null;
  if (optErr) e.productOptions = optErr;
  if (d.experience?.cta?.action === "whatsapp" && !d.brand.whatsapp) e.brandWhatsapp = "El botón abre WhatsApp: falta el número de la marca";
  if (d.experience?.cta?.action === "form" && !d.showForm && d.status === "published") e.showForm = "El botón abre el formulario: actívalo";
  return e;
}
