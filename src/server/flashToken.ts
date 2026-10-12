// Permiso de la oferta con cuenta regresiva (D-60, modo «precio»): el servidor fija para cada visitante cuándo
// termina su oferta y lo firma (HMAC con clave derivada de IP_HASH_SALT). Sin permiso válido, o vencido, el pedido
// se cobra con el precio de después. Quien borra su navegador recibe una cuenta nueva (como cualquier visitante nuevo).
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const FLASH_GRACE_MS = 2 * 60_000; // tiempo para terminar de llenar el formulario

function key(): Buffer {
  if (!process.env.IP_HASH_SALT && process.env.NODE_ENV === "production") throw new Error("falta IP_HASH_SALT");
  return createHash("sha256").update(`flash:${process.env.IP_HASH_SALT || "dev-salt-no-usar-en-produccion"}`).digest();
}

export function flashToken(campaignId: string, endsAt: number): string {
  const payload = Buffer.from(`${campaignId}.${endsAt}`).toString("base64url");
  return `${payload}.${createHmac("sha256", key()).update(payload).digest("base64url")}`;
}

/** Fin de la oferta firmado para esa campaña, o null si el permiso no es válido. */
export function verifyFlashToken(token: unknown, campaignId: string): number | null {
  if (typeof token !== "string" || token.length > 300) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const want = createHmac("sha256", key()).update(payload).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const [id, ends] = Buffer.from(payload, "base64url").toString().split(".");
  const n = Number(ends);
  return id === campaignId && Number.isFinite(n) ? n : null;
}

/** ¿Vale todavía el precio del live? (con margen para terminar el formulario) */
export const flashActive = (token: unknown, campaignId: string, now = Date.now()) => {
  const ends = verifyFlashToken(token, campaignId);
  return ends !== null && now <= ends + FLASH_GRACE_MS;
};
