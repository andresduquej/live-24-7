// Política de datos de la tienda en la casilla de autorización (B1), para marcas integradas.
import type { StoredCampaign } from "./types.ts";
import { getPolicy, getZones, tiendaConfig, type Policy } from "./tienda.ts";
import { normalizeCoverage } from "../lib/order.ts";

/** Política vigente de la tienda para la marca de la campaña; null si la marca no está integrada o no hay política. */
export async function storePolicyFor(c: StoredCampaign): Promise<Policy | null> {
  const cfg = tiendaConfig(c.storeKey);
  return cfg ? getPolicy(cfg) : null;
}

/** Cobertura efectiva: lo que apagó la campaña + las zonas sin envío de la tienda (N1). Misma regla en el
 *  formulario y en el servidor; si la tienda no responde, la última conocida (o solo la de la campaña). */
export async function storeCoverageFor(c: StoredCampaign) {
  const own = c.experience.form.coverage;
  const cfg = tiendaConfig(c.storeKey);
  const z = cfg ? await getZones(cfg) : null;
  return z?.excluded.length ? normalizeCoverage({ excluded: [...own.excluded, ...z.excluded] }) : own;
}

/** P-49: zonas sin envío de la tienda para mostrarlas en el editor (solo lectura). undefined = la marca no está integrada;
 *  null = la tienda no respondió y no hay zonas conocidas (el formulario solo quita las de la campaña). */
export async function storeZonesForBrand(storeKey: string | null | undefined, env?: Record<string, string | undefined>): Promise<string[] | null | undefined> {
  const cfg = tiendaConfig(storeKey, env);
  if (!cfg) return undefined;
  const z = await getZones(cfg);
  return z ? z.excluded : null;
}

/** Copia de la campaña con el texto de la tienda en la casilla de autorización y sus zonas sin envío. */
export async function withStorePolicy(c: StoredCampaign): Promise<StoredCampaign> {
  const [p, coverage] = await Promise.all([storePolicyFor(c), storeCoverageFor(c)]);
  const form = { ...c.experience.form, coverage, ...(p ? { consent: p.texto, policyVersion: p.version } : {}) };
  return { ...c, experience: { ...c.experience, form } };
}
