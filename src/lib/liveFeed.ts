// Chat del live (D-33): comentarios programados según el segundo del video + eventos en tiempo real
// (entradas, saludos y mensajes del visitante). Lógica pura, sin React, para poder probarla.
import type { ScheduledComment } from "./campaigns.ts";
import { fill, viewerName, type Experience } from "./experience.ts";

export type FeedKind = "brand" | "viewer" | "join" | "me";
export type FeedMsg = { id: string; kind: FeedKind; name: string; text: string };

/** Número de 3 dígitos estable a partir de un texto (para "Usuario #" de los comentarios programados). */
export function numberFor(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return 100 + (Math.abs(h) % 900);
}

export const randomNumber = () => 100 + Math.floor(Math.random() * 900);

/** Mensaje de chat de un comentario programado. "#" en el nombre de un espectador → número estable. */
export function scheduledMsg(c: ScheduledComment, index: number, visitorSeed: number): FeedMsg {
  const name = c.viewer && c.name.includes("#") ? c.name.replace("#", String(numberFor(`${visitorSeed}:${index}:${c.t}`))) : c.name;
  return { id: `s${index}`, kind: c.viewer ? "viewer" : "brand", name, text: c.text };
}

/** Índices de comentarios programados que ya deben verse en el segundo `time`. */
export function dueComments(comments: ScheduledComment[], time: number): number[] {
  const out: number[] = [];
  comments.forEach((c, i) => {
    if (c.t <= time) out.push(i);
  });
  return out;
}

export function joinMsg(exp: Experience, name: string, id: string): FeedMsg {
  return { id, kind: "join", name, text: fill(exp.joins.text, name) };
}

export function greetingMsg(exp: Experience, host: string, name: string, id: string): FeedMsg | null {
  if (!exp.greeting) return null;
  return { id, kind: "brand", name: exp.hostName || host, text: fill(exp.greeting, name) };
}

/** Siguiente espera (ms) entre entradas simuladas: ±40 % alrededor del promedio configurado. */
export function nextJoinDelay(everySec: number, rnd = Math.random()): number {
  return Math.round(everySec * 1000 * (0.6 + 0.8 * rnd));
}

export { viewerName };

/** Contador de espectadores (D-47): arranca en un número al azar del rango y se mueve poco a poco,
 *  como un live real (sube y baja unos pocos por ciento), sin salirse del rango. */
export function startViewers(min: number, max: number, rnd = Math.random()): number {
  return Math.round(min + (max - min) * (0.25 + 0.5 * rnd));
}
export function nextViewers(cur: number, min: number, max: number, rnd = Math.random()): number {
  const span = Math.max(1, max - min);
  const step = Math.max(1, Math.round(span * 0.04));
  const drift = cur < min + span * 0.2 ? 0.3 : cur > max - span * 0.2 ? -0.3 : 0; // vuelve hacia el centro
  const next = Math.round(cur + (rnd - 0.5 + drift) * 2 * step);
  return Math.min(max, Math.max(min, next));
}
/** 234 → "234"; 1234 → "1,2 mil"; 12500 → "12,5 mil". */
export function formatViewers(n: number): string {
  if (n < 1000) return String(n);
  return `${(Math.floor(n / 100) / 10).toLocaleString("es-CO", { maximumFractionDigits: 1 })} mil`;
}
