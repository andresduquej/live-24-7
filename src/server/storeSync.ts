// Sincronización con la tienda (contrato §6): envía la cola (outbox) y consulta estados y guías.
// Seguro con varias instancias: la base reparte los envíos con arriendo (outbox_claim … skip locked).
import { ORDER_STATUSES, type OrderStatus, type Store } from "./types.ts";
import { buildOrderBody, getOrderState, getPolicy, MissingSkuError, postOrder, tiendaConfig, FINAL_STORE_STATES } from "./tienda.ts";

type Fetch = typeof fetch;
type Opts = { fetch?: Fetch; env?: Record<string, string | undefined>; now?: () => number; log?: (m: string) => void };

/** Espera tras cada intento fallido: 1 min, 5 min, 15 min, 1 h y luego cada 6 h (hasta 72 h). */
export function backoffMs(attempts: number): number {
  return [60_000, 300_000, 900_000, 3_600_000][attempts - 1] ?? 6 * 3_600_000;
}
export const GIVE_UP_MS = 72 * 3_600_000;

/** Procesa los envíos vencidos. Devuelve cuántos tomó. Nunca lanza por un pedido individual. */
export async function processOutbox(store: Store, opts: Opts = {}): Promise<number> {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? ((m: string) => console.warn(`[tienda] ${m}`));
  const rows = await store.claimOutbox(10, 60);
  for (const row of rows) {
    try {
      const ctx = await store.integrationContext(row.orderId);
      if (!ctx) {
        await store.finishOutbox(row.orderId, { done: true, attempts: row.attempts, lastError: "pedido no encontrado" });
        continue;
      }
      const cfg = tiendaConfig(ctx.storeKey, opts.env);
      if (!cfg) {
        // Falta token o URL: no se pierde; se vuelve a intentar en 6 h y el panel lo muestra.
        await store.updateStoreFields(row.orderId, { storeState: "config", storeError: "Falta la configuración de la tienda (token o URL)" });
        await store.finishOutbox(row.orderId, { done: false, nextAt: new Date(now() + 6 * 3_600_000), attempts: row.attempts, lastError: "config" });
        continue;
      }
      let body = row.body;
      if (!body) {
        try {
          body = buildOrderBody(ctx);
        } catch (e) {
          if (!(e instanceof MissingSkuError)) throw e;
          await store.updateStoreFields(row.orderId, { storeState: "por_revisar", storeError: e.message.slice(0, 300) });
          await store.finishOutbox(row.orderId, { done: true, attempts: row.attempts, lastError: "sku" });
          continue;
        }
        await store.freezeOutboxBody(row.orderId, body); // B9: los reintentos envían exactamente el mismo cuerpo
      }
      const attempts = row.attempts + 1;
      const r = await postOrder(cfg, ctx.order.requestId, body, opts.fetch);
      switch (r.kind) {
        case "ok":
          await store.updateStoreFields(row.orderId, {
            storeState: "enviado", storeCode: r.code, storeTotalCop: r.totalCop, storeStatus: r.estado, storeError: null,
            ...(isOrderStatus(r.estado) ? { status: r.estado } : {}),
          });
          await store.finishOutbox(row.orderId, { done: true, attempts });
          break;
        case "total_distinto":
          await store.updateStoreFields(row.orderId, {
            storeState: "por_revisar", storeTotalCop: r.totalCop,
            storeError: `La tienda calcula otro total${r.totalCop ? ` ($ ${r.totalCop.toLocaleString("es-CO")})` : ""}`,
          });
          await store.finishOutbox(row.orderId, { done: true, attempts, lastError: "409 total_distinto" });
          break;
        case "clave_reutilizada":
          await store.updateStoreFields(row.orderId, { storeState: "por_revisar", storeError: "La tienda ya tiene un pedido con esta clave y otros datos" });
          await store.finishOutbox(row.orderId, { done: true, attempts, lastError: "409 clave_reutilizada" });
          break;
        case "politica_desactualizada":
          // La política cambió: se refresca para los próximos compradores. Este pedido NO se reenvía con un texto
          // que el comprador no aceptó; queda por revisar (desviación informada a la tienda).
          await getPolicy(cfg, { fetch: opts.fetch, force: true });
          await store.updateStoreFields(row.orderId, { storeState: "por_revisar", storeError: "La tienda cambió su política de datos después del pedido" });
          await store.finishOutbox(row.orderId, { done: true, attempts, lastError: "422 politica_desactualizada" });
          break;
        case "rechazado":
          await store.updateStoreFields(row.orderId, { storeState: "rechazado_tienda", storeError: `${r.error}${r.detalle ? `: ${r.detalle}` : ""}` });
          await store.finishOutbox(row.orderId, { done: true, attempts, lastError: `422 ${r.error}` });
          break;
        case "auth":
          await store.updateStoreFields(row.orderId, { storeState: "config", storeError: "La tienda rechazó el token de la marca" });
          await store.finishOutbox(row.orderId, { done: false, nextAt: new Date(now() + 6 * 3_600_000), attempts, lastError: "401" });
          log(`token rechazado para la marca ${cfg.key}`);
          break;
        case "temporal": {
          const giveUp = now() - Date.parse(row.createdAt) > GIVE_UP_MS;
          if (giveUp) await store.updateStoreFields(row.orderId, { storeState: "sin_enviar", storeError: `No se pudo enviar en 72 h (${r.why})` });
          await store.finishOutbox(row.orderId, { done: giveUp, nextAt: new Date(now() + backoffMs(attempts)), attempts, lastError: r.why });
          break;
        }
      }
    } catch (e) {
      log(`envío ${row.orderId.slice(0, 8)}: ${(e as Error).message}`); // sin datos personales
      await store.finishOutbox(row.orderId, { done: false, nextAt: new Date(now() + backoffMs(row.attempts + 1)), attempts: row.attempts + 1, lastError: "error interno" }).catch(() => {});
    }
  }
  return rows.length;
}

const isOrderStatus = (s: string | null): s is OrderStatus => !!s && (ORDER_STATUSES as readonly string[]).includes(s);

/** Consulta estado, guía y transportadora de los pedidos enviados (cada 10 min, 30 días). */
export async function pollStatuses(store: Store, opts: Opts = {}): Promise<number> {
  const list = await store.ordersToPoll(20);
  const at = new Date((opts.now ?? Date.now)()).toISOString();
  for (const o of list) {
    const cfg = tiendaConfig(o.storeKey, opts.env);
    if (!cfg) continue;
    const s = await getOrderState(cfg, o.requestId, opts.fetch);
    if (s === null || s === "no_existe" || s === "auth") {
      await store.updateStoreFields(o.id, { storeCheckedAt: at, ...(s === "auth" ? { storeError: "La tienda rechazó el token de la marca" } : {}) });
      continue;
    }
    await store.updateStoreFields(o.id, {
      storeCheckedAt: at, storeStatus: s.estado, storeGuide: s.guia, storeCarrier: s.transportadora, storeTrackingUrl: s.rastreo,
      ...(s.code ? { storeCode: s.code } : {}), ...(s.totalCop !== null ? { storeTotalCop: s.totalCop } : {}),
      ...(isOrderStatus(s.estado) ? { status: s.estado } : {}),
    });
  }
  return list.length;
}

export const isFinalStoreState = (s: string | null | undefined) => !!s && FINAL_STORE_STATES.includes(s);

/** Arranca los ciclos en el servidor (instrumentation). Solo si hay TIENDA_URL. */
export function startStoreSync(getStore: () => Store) {
  if (!process.env.TIENDA_URL) return;
  const g = globalThis as { __lvStoreSync?: boolean };
  if (g.__lvStoreSync) return;
  g.__lvStoreSync = true;
  let busy = false;
  const loop = async () => {
    if (busy) return;
    busy = true;
    try {
      const store = getStore();
      while ((await processOutbox(store)) === 10) {} // vacía la cola en tandas de 10
      await pollStatuses(store);
    } catch (e) {
      console.warn("[tienda] ciclo:", (e as Error).message);
    } finally {
      busy = false;
    }
  };
  setInterval(loop, 30_000).unref?.();
  setTimeout(loop, 5_000).unref?.();
}
