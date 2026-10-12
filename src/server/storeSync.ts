// Sincronización con la tienda (contrato §6): envía la cola (outbox) y consulta estados y guías.
// Seguro con varias instancias: la base reparte los envíos con arriendo (outbox_claim … skip locked).
import { randomUUID } from "node:crypto";
import { ORDER_STATUSES, type OrderStatus, type Store, type SuppressionFinish } from "./types.ts";
import { buildOrderBody, getOrderState, getPolicy, MissingSkuError, postOrder, postSuppression, tiendaConfig, tiendaHmac, FINAL_STORE_STATES } from "./tienda.ts";

type Fetch = typeof fetch;
type Opts = { fetch?: Fetch; env?: Record<string, string | undefined>; now?: () => number; log?: (m: string) => void; paceMs?: number };
/** Arriendo: 10 envíos × (8 s + base) con margen (A10-04). */
export const LEASE_SECONDS = 300;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera tras cada intento fallido: 1 min, 5 min, 15 min, 1 h y luego cada 6 h (hasta 72 h). */
export function backoffMs(attempts: number): number {
  return [60_000, 300_000, 900_000, 3_600_000][attempts - 1] ?? 6 * 3_600_000;
}
export const GIVE_UP_MS = 72 * 3_600_000;

/** Procesa los envíos vencidos. Devuelve cuántos tomó. Nunca lanza por un pedido individual. */
export async function processOutbox(store: Store, opts: Opts = {}): Promise<number> {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? ((m: string) => console.warn(`[tienda] ${m}`));
  const owner = randomUUID();
  const rows = await store.claimOutbox(10, LEASE_SECONDS, owner);
  const lastSend = new Map<string, number>();
  for (const row of rows) {
    // Solo quien tomó el envío lo cierra (A10-04).
    const finish = (r: Parameters<Store["finishOutbox"]>[1]) => store.finishOutbox(row.orderId, r, owner);
    try {
      const ctx = await store.integrationContext(row.orderId);
      if (!ctx || ctx.order.suppressedAt) {
        // Borrado o con datos suprimidos (Ley 1581): no sale (A10-01/02/20).
        await finish({ done: true, attempts: row.attempts, lastError: ctx ? "suprimido" : "pedido no encontrado", clearBody: true });
        continue;
      }
      const cfg = tiendaConfig(ctx.storeKey, opts.env);
      if (!cfg) {
        // Falta token o URL: no se pierde; se vuelve a intentar en 6 h y el panel lo muestra.
        await store.updateStoreFields(row.orderId, { storeState: "config", storeError: "Falta la configuración de la tienda (token o URL)" });
        await finish({ done: false, nextAt: new Date(now() + 6 * 3_600_000), attempts: row.attempts, lastError: "config" });
        continue;
      }
      let body = row.body;
      if (!body) {
        try {
          body = buildOrderBody(ctx);
        } catch (e) {
          if (!(e instanceof MissingSkuError)) throw e;
          await store.updateStoreFields(row.orderId, { storeState: "por_revisar", storeError: e.message.slice(0, 300) });
          await finish({ done: true, attempts: row.attempts, lastError: "sku" });
          continue;
        }
        // B9: los reintentos envían exactamente el mismo cuerpo; si otro lo congeló antes, se usa ese.
        body = await store.freezeOutboxBody(row.orderId, body, owner);
        if (!body) continue; // el arriendo ya no es nuestro
      }
      // B2: menos de 1 solicitud por segundo por marca.
      const wait = (lastSend.get(cfg.key) ?? 0) + (opts.paceMs ?? 1000) - Date.now();
      if (wait > 0) await sleep(wait);
      lastSend.set(cfg.key, Date.now());
      // A18-01: barrera justo antes de enviar. Si una supresión cerró este envío (o el arriendo ya no es nuestro), no sale.
      if (!(await store.outboxStillMine(row.orderId, owner, LEASE_SECONDS))) {
        log(`envío ${row.orderId.slice(0, 8)} cerrado antes de salir (supresión o arriendo vencido)`); // sin datos personales
        continue;
      }
      const attempts = row.attempts + 1;
      const r = await postOrder(cfg, ctx.order.requestId, body, opts.fetch);
      switch (r.kind) {
        case "ok":
          await store.updateStoreFields(row.orderId, {
            storeState: "enviado", storeCode: r.code, storeTotalCop: r.totalCop, storeStatus: r.estado, storeError: null,
            ...(isOrderStatus(r.estado) ? { status: r.estado } : {}),
          });
          await finish({ done: true, attempts, clearBody: true }); // la tienda ya lo tiene: no se guardan datos de más
          break;
        case "total_distinto":
          await store.updateStoreFields(row.orderId, {
            storeState: "por_revisar", storeTotalCop: r.totalCop,
            storeError: `La tienda calcula otro total${r.totalCop ? ` ($ ${r.totalCop.toLocaleString("es-CO")})` : ""}`,
          });
          await finish({ done: true, attempts, lastError: "409 total_distinto" });
          break;
        case "clave_reutilizada":
          await store.updateStoreFields(row.orderId, { storeState: "por_revisar", storeError: "La tienda ya tiene un pedido con esta clave y otros datos" });
          await finish({ done: true, attempts, lastError: "409 clave_reutilizada" });
          break;
        case "politica_desactualizada":
          // La política cambió: se refresca para los próximos compradores. Este pedido NO se reenvía con un texto
          // que el comprador no aceptó; queda por revisar (desviación informada a la tienda).
          await getPolicy(cfg, { fetch: opts.fetch, force: true });
          await store.updateStoreFields(row.orderId, { storeState: "por_revisar", storeError: "La tienda cambió su política de datos después del pedido" });
          await finish({ done: true, attempts, lastError: "422 politica_desactualizada" });
          break;
        case "rechazado": {
          // Mensajes claros para los 422 definitivos que la tienda anunció (RESPUESTA-2 §5).
          const known: Record<string, string> = {
            "consentimiento.aceptadoEn": "La autorización del comprador tiene más de 75 h: confírmalo por WhatsApp y crea un pedido nuevo",
            "direccion.codigoDane": "La tienda no reconoce el municipio (código DANE)",
            zona_sin_envio: "La tienda no envía a ese municipio",
            producto_no_disponible: "El producto está apagado para el live en la tienda («Disponible en el live»)", // RESPUESTA-4 A5
          };
          const msg = known[r.error] ?? known[r.detalle] ?? `${r.error}${r.detalle ? `: ${r.detalle}` : ""}`;
          await store.updateStoreFields(row.orderId, { storeState: "rechazado_tienda", storeError: msg });
          await finish({ done: true, attempts, lastError: `422 ${r.error}` });
          break;
        }
        case "auth":
          await store.updateStoreFields(row.orderId, { storeState: "config", storeError: "La tienda rechazó el token de la marca" });
          await finish({ done: false, nextAt: new Date(now() + 6 * 3_600_000), attempts, lastError: "401" });
          log(`token rechazado para la marca ${cfg.key}`);
          break;
        case "temporal": {
          const giveUp = now() - Date.parse(row.retryFrom ?? row.createdAt) > GIVE_UP_MS; // «Reintentar» da 72 h nuevas (A10-05)
          if (giveUp) await store.updateStoreFields(row.orderId, { storeState: "sin_enviar", storeError: `No se pudo enviar en 72 h (${r.why})` });
          await finish({ done: giveUp, nextAt: new Date(now() + backoffMs(attempts)), attempts, lastError: r.why });
          break;
        }
      }
    } catch (e) {
      log(`envío ${row.orderId.slice(0, 8)}: ${(e as Error).message}`); // sin datos personales
      await finish({ done: false, nextAt: new Date(now() + backoffMs(row.attempts + 1)), attempts: row.attempts + 1, lastError: "error interno" }).catch(() => {});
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
    try {
    const cfg = tiendaConfig(o.storeKey, opts.env);
    if (!cfg) continue;
    const s = await getOrderState(cfg, o.requestId, opts.fetch);
    if (s === "no_existe") {
      // La tienda dice que no lo tiene: alerta en el panel (A10-17).
      await store.updateStoreFields(o.id, { storeCheckedAt: at, storeState: "por_revisar", storeError: "La tienda no encuentra este pedido" });
      continue;
    }
    if (s === null || s === "auth") {
      await store.updateStoreFields(o.id, { storeCheckedAt: at, ...(s === "auth" ? { storeError: "La tienda rechazó el token de la marca" } : {}) });
      continue;
    }
    await store.updateStoreFields(o.id, {
      storeCheckedAt: at, storeStatus: s.estado, storeGuide: s.guia, storeCarrier: s.transportadora, storeTrackingUrl: s.rastreo,
      ...(s.code ? { storeCode: s.code } : {}), ...(s.totalCop !== null ? { storeTotalCop: s.totalCop } : {}),
      ...(isOrderStatus(s.estado) ? { status: s.estado } : {}),
    });
    } catch (e) {
      // Un pedido con datos raros no detiene la consulta de los demás (A10-06).
      console.warn("[tienda] consulta:", (e as Error).message);
      await store.updateStoreFields(o.id, { storeCheckedAt: at }).catch(() => {});
    }
  }
  return list.length;
}

export const isFinalStoreState = (s: string | null | undefined) => !!s && FINAL_STORE_STATES.includes(s);

/** Reenvío a la tienda de las supresiones pedidas directamente a Live (T3, RESPUESTA-5 §4). Nunca lanza por una
 *  solicitud individual. 202 → «enviado» (y se borra el dato); 409 → otra fecha y firma enseguida; 401 → revisar la
 *  firma (6 h); 413/422 → «fallido»; caída o red → espera creciente hasta 72 h y luego «fallido» (con «Reintentar»). */
export async function processSuppressions(store: Store, opts: Opts = {}): Promise<number> {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? ((m: string) => console.warn(`[tienda] ${m}`));
  const owner = randomUUID();
  const rows = await store.claimSuppressions(10, 120, owner);
  for (const row of rows) {
    const finish = (r: SuppressionFinish) => store.finishSuppression(row.id, owner, r);
    const attempts = row.attempts + 1;
    // A18-03: el plazo es «hasta 72 h»: a las 72 h justas ya no se envía (antes de cualquier intento).
    const giveUp = () => now() - Date.parse(row.retryFrom ?? row.createdAt) >= GIVE_UP_MS;
    try {
      if (giveUp()) {
        await finish({ state: "fallido", attempts: row.attempts, error: "72 h sin que la tienda la recibiera: revisa y usa «Reintentar»" });
        continue;
      }
      const cfg = tiendaConfig(row.storeKey, opts.env);
      const hmac = tiendaHmac(row.storeKey, opts.env);
      const subject = row.pedidoLive ? { pedidoLive: row.pedidoLive } : row.whatsapp ? { whatsapp: row.whatsapp } : null;
      if (!subject) {
        await finish({ state: "fallido", attempts: row.attempts, error: "sin dato del titular" });
        continue;
      }
      if (!cfg || !hmac) {
        // Falta URL, token o HMAC de la marca: no se pierde; el panel lo muestra y se reintenta.
        await finish(giveUp() ? { state: "fallido", attempts: row.attempts, error: "Falta la configuración de la tienda (URL, token o HMAC)" }
          : { state: "pendiente", attempts: row.attempts, nextAt: new Date(now() + 10 * 60_000), error: "Falta la configuración de la tienda (URL, token o HMAC)" });
        continue;
      }
      const r = await postSuppression(cfg, hmac, subject, opts.fetch);
      switch (r.kind) {
        case "ok":
          await finish({ state: "enviado", attempts, request: r.solicitud, deadline: r.plazo });
          break;
        case "repetida":
          await finish(giveUp() ? { state: "fallido", attempts, error: "409 firma_repetida durante 72 h" } // A17-06
            : { state: "pendiente", attempts, nextAt: new Date(now() + (attempts <= 3 ? 5_000 : backoffMs(attempts))), error: "409 firma_repetida" });
          break;
        case "auth":
          await finish(giveUp() ? { state: "fallido", attempts, error: "401: la tienda rechazó la firma (revisar TIENDA_HMAC de la marca)" }
            : { state: "pendiente", attempts, nextAt: new Date(now() + 6 * 3_600_000), error: "401: la tienda rechazó la firma (revisar TIENDA_HMAC de la marca)" });
          log(`firma de supresión rechazada para la marca ${cfg.key}`);
          break;
        case "definitivo":
          await finish({ state: "fallido", attempts, error: `${r.status} ${r.error}` });
          break;
        case "temporal":
          await finish(giveUp() ? { state: "fallido", attempts, error: `Sin respuesta de la tienda en 72 h (${r.why})` }
            : { state: "pendiente", attempts, nextAt: new Date(now() + backoffMs(attempts)), error: r.why });
          break;
      }
    } catch (e) {
      log(`supresión ${row.id.slice(0, 8)}: ${(e as Error).message}`); // sin datos personales
      // A17-06: también aquí se respeta el límite de 72 h (queda «fallida», con el dato, para «Reintentar»).
      await finish(giveUp() ? { state: "fallido", attempts, error: "error interno durante 72 h" }
        : { state: "pendiente", attempts, nextAt: new Date(now() + backoffMs(attempts)), error: "error interno" }).catch(() => {});
    }
  }
  return rows.length;
}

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
      while ((await processSuppressions(store)) === 10) {} // supresiones pedidas a Live → tienda (T3)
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
