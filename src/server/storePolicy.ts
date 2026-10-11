// Política de datos de la tienda en la casilla de autorización (B1), para marcas integradas.
import type { StoredCampaign } from "./types.ts";
import { getPolicy, tiendaConfig, type Policy } from "./tienda.ts";

/** Política vigente de la tienda para la marca de la campaña; null si la marca no está integrada o no hay política. */
export async function storePolicyFor(c: StoredCampaign): Promise<Policy | null> {
  const cfg = tiendaConfig(c.storeKey);
  return cfg ? getPolicy(cfg) : null;
}

/** Copia de la campaña con el texto de la tienda en la casilla de autorización. */
export async function withStorePolicy(c: StoredCampaign): Promise<StoredCampaign> {
  const p = await storePolicyFor(c);
  if (!p) return c;
  return { ...c, experience: { ...c.experience, form: { ...c.experience.form, consent: p.texto, policyVersion: p.version } } };
}
