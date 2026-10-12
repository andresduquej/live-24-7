// Seguimiento automático desde el chat (D-52): «estuviste en el live, entra aquí y compra» con enlace personal.
// Solo a quien AUTORIZÓ en el live. Si ya compró, no se le escribe. Sin Botcake configurado → «sin_canal».
import { randomUUID } from "node:crypto";
import type { Store } from "./types.ts";
import { botcakeConfig, sendFlow } from "./botcake.ts";
import { publicOrigin } from "./domains.ts";

type Opts = { fetch?: typeof fetch; env?: Record<string, string | undefined>; origin?: string; base?: string };

export async function processFollowups(store: Store, opts: Opts = {}): Promise<number> {
  // Arriendo de 600 s con dueño (A11-05): 10 envíos × 10 s + consultas, con margen.
  const owner = randomUUID();
  const list = await store.claimFollowups(10, 600, owner);
  // Enlace con el dominio propio de la marca si lo tiene verificado (D-59).
  const originFor = async (brandId: string) => (opts.origin ?? (await publicOrigin(store, brandId))).replace(/\/$/, "");
  for (const l of list) {
    try {
      if (await store.hasOrderSince(l.brandId, l.whatsapp, l.consentAt)) {
        await store.finishFollowup(l.id, owner, "compro");
        continue;
      }
      const c = l.campaignId ? await store.campaignSlugById(l.campaignId) : null;
      if (!c || !c.experience.followUp.enabled) {
        await store.finishFollowup(l.id, owner, "sin_canal", "Seguimiento apagado en la campaña");
        continue;
      }
      const fu = c.experience.followUp;
      const flowId = (l.intent && fu.flows[l.intent]) || fu.flowId;
      const cfg = botcakeConfig(c.storeKey, opts.env);
      if (!cfg || !flowId) {
        await store.finishFollowup(l.id, owner, "sin_canal", !cfg ? "Falta conectar Botcake para esta marca" : "Falta el ID del flujo de Botcake");
        continue;
      }
      const link = `${await originFor(l.brandId)}/v/${c.slug}?r=${l.refCode}`;
      const r = await sendFlow(cfg, l.whatsapp, flowId, { link, producto: c.product, marca: c.brand, codigo: l.refCode, intencion: l.intent ?? "otro" }, opts);
      if (r.ok) await store.finishFollowup(l.id, owner, "enviado");
      else if (r.uncertain) await store.finishFollowup(l.id, owner, "revisar", r.why); // no se reenvía a ciegas
      else if (r.temporary) await store.finishFollowup(l.id, owner, "pendiente", r.why, 15 * 60); // máx. 3 intentos
      else await store.finishFollowup(l.id, owner, "fallido", r.why);
    } catch (e) {
      console.warn("[seguimiento]", (e as Error).message);
      await store.finishFollowup(l.id, owner, "pendiente", "error interno", 15 * 60).catch(() => {});
    }
  }
  return list.length;
}

export function startFollowupSync(getStore: () => Store) {
  const g = globalThis as { __lvFollowup?: boolean };
  if (g.__lvFollowup) return;
  g.__lvFollowup = true;
  let busy = false;
  const loop = async () => {
    if (busy) return;
    busy = true;
    try {
      await processFollowups(getStore());
    } catch (e) {
      console.warn("[seguimiento] ciclo:", (e as Error).message);
    } finally {
      busy = false;
    }
  };
  setInterval(loop, 60_000).unref?.();
  setTimeout(loop, 8_000).unref?.();
}
