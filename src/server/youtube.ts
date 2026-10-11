// Comprobación de que un video de YouTube se puede insertar (oEmbed público, sin clave).
// URL fija y id validado con regex: no hay SSRF.
import { YT_ID } from "../lib/campaignDraft.ts";

export type EmbedCheck = "ok" | "embed_disabled" | "not_found" | "unknown";

export async function checkYouTubeEmbed(id: string, timeoutMs = 4000): Promise<EmbedCheck> {
  if (!YT_ID.test(id)) return "not_found";
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: "error", cache: "no-store" });
    if (res.ok) return "ok";
    if (res.status === 401 || res.status === 403) return "embed_disabled";
    if (res.status === 404 || res.status === 400) return "not_found";
    return "unknown";
  } catch {
    return "unknown"; // sin red: no bloquear el guardado; el operador lo verá en la vista previa
  }
}
