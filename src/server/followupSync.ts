// Seguimiento automático desde el chat (D-52): «estuviste en el live, entra aquí y compra» con enlace personal.
// Solo a quien AUTORIZÓ en el live. Si ya compró, no se le escribe. Sin Botcake configurado → «sin_canal».
import type { Store } from "./types.ts";
import { botcakeConfig, sendFlow } from "./botcake.ts";

type Opts = { fetch?: typeof fetch; env?: Record<string, string | undefined>; origin?: string; base?: string };

export async function processFollowups(store: Store, opts: Opts = {}): Promise<number> {
  const list = await store.claimFollowups(10, 120);
  const origin = (opts.origin ?? process.env.APP_ORIGIN ?? "").replace(/\/$/, "");
  for (const l of list) {
    try {
      if (await store.hasOrderSince(l.brandId, l.whatsapp, l.createdAt)) {
        await store.finishFollowup(l.id, "compro");
        continue;
      }
      const c = l.campaignId ? await store.campaignSlugById(l.campaignId) : null;
      if (!c || !c.experience.followUp.enabled) {
        await store.finishFollowup(l.id, "sin_canal", "Seguimiento apagado en la campaña");
        continue;
      }
      const fu = c.experience.followUp;
      const flowId = (l.intent && fu.flows[l.intent]) || fu.flowId;
      const cfg = botcakeConfig(c.storeKey, opts.env);
      if (!cfg || !flowId) {
        await store.finishFollowup(l.id, "sin_canal", !cfg ? "Falta conectar Botcake para esta marca" : "Falta el ID del flujo de Botcake");
        continue;
      }
      const link = `${origin}/v/${c.slug}?r=${l.refCode}`;
      const r = await sendFlow(cfg, l.whatsapp, flowId, { link, producto: c.product, marca: c.brand, codigo: l.refCode, intencion: l.intent ?? "otro" }, opts);
      if (r.ok) await store.finishFollowup(l.id, "enviado");
      else if (r.temporary) await store.finishFollowup(l.id, "pendiente", r.why, new Date(Date.now() + 15 * 60_000));
      else await store.finishFollowup(l.id, "fallido", r.why);
    } catch (e) {
      console.warn("[seguimiento]", (e as Error).message);
      await store.finishFollowup(l.id, "pendiente", "error interno", new Date(Date.now() + 15 * 60_000)).catch(() => {});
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
