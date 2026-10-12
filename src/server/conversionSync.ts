// Barrido de conversiones (A12-06): la compra con upsell se envía al decidir o al vencer la ventana (hasta ~15 min)
// con un temporizador en memoria; si el servidor se reinicia en ese lapso, este barrido la envía después.
// Sin IP, navegador ni cookies (no se guardan): la coincidencia en las plataformas es menor, pero el evento no se pierde.
import { dispatchPurchase } from "./conversions.ts";
import type { Store } from "./types.ts";
import { publicOrigin } from "./domains.ts";

/** Pedidos de más de 20 min sin conversión: se envía (o, sin píxeles, se marca) una sola vez. */
export async function sweepConversions(store: Store) {
  const list = await store.pendingConversions(20 * 60, 20);
  let n = 0;
  for (const o of list) {
    try {
      const c = await store.campaignSlugById(o.campaignId);
      const px = c?.experience.pixels;
      if (!px || (!px.meta && !px.tiktok && !px.ga4)) {
        await store.claimConversion(o.id); // sin píxeles: se marca para no volver a revisarlo
        continue;
      }
      const brandId = (await store.getOrder(o.id))?.brandId;
      const origin = brandId ? await publicOrigin(store, brandId) : (process.env.APP_ORIGIN ?? "");
      await dispatchPurchase(store, o.id, px, { url: `${origin}/v/${c!.slug}`, ip: "", userAgent: "", cookies: {} });
      n++;
    } catch (e) {
      console.warn("[conversiones] barrido:", (e as Error).message);
    }
  }
  return n;
}

export function startConversionSync(getStore: () => Store) {
  const g = globalThis as { __lvConv?: boolean };
  if (g.__lvConv) return;
  g.__lvConv = true;
  let busy = false;
  const loop = async () => {
    if (busy) return;
    busy = true;
    try {
      await sweepConversions(getStore());
    } catch (e) {
      console.warn("[conversiones] ciclo:", (e as Error).message);
    } finally {
      busy = false;
    }
  };
  setInterval(loop, 5 * 60_000).unref?.();
}
