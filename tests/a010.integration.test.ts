// Regresión de la auditoría A-010 (sondas P1–P4 del auditor, ahora con el resultado correcto esperado).
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const { emptyDraft } = await import(`../src/lib/campaignDraft.ts`);
const { defaultExperience } = await import(`../src/lib/experience.ts`);
const { createSupabaseStore } = await import(`../src/server/supabaseStore.ts`);
const { processOutbox, pollStatuses } = await import(`../src/server/storeSync.ts`);
const { tiendaConfig, getPolicy, daneCode } = await import(`../src/server/tienda.ts`);
const { startSim } = await import(`../scripts/tienda-sim.ts`);

import { execFileSync } from "node:child_process";
/** SQL directo a la base de pruebas (solo para preparar escenarios). */
const sql = (q: string) =>
  execFileSync("docker", ["exec", "-i", process.env.TEST_PG_CONTAINER ?? "live247-pg", "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1"], { input: q }).toString().trim();
/** Que la consulta de estados tome solo este pedido (la base de pruebas acumula pedidos de otras corridas). */
const onlyPoll = (orderId: string) => sql(`update orders set store_checked_at = now() where store_state = 'enviado' and id <> '${orderId}';`);
const url = process.env.TEST_REST_URL!;
const opts = { skip: !url && "TEST_REST_URL no definido" };
const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${url}/${path}`, { ...init, headers: { "content-type": "application/json", prefer: "return=representation", ...(init.headers as object) } });
const SKUS = { "S|Negro": "CAM-TF-S-NEG", "XXL|Negro": "CAM-TF-XXL-NEG" };

async function setup() {
  const s = createSupabaseStore({ restUrl: url, key: "local" });
  const sim = await startSim({ port: 0 });
  const exp = defaultExperience();
  exp.form.upsell = { ...exp.form.upsell, enabled: true, productName: "Collar de conchitas", offerCop: 12900, regularCop: 25000, sku: "COLLAR-CONCHAS" };
  const id = await s.saveCampaign({
    ...emptyDraft(), brand: { name: "Audit " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: ["S", "XXL"], colors: ["Negro"], tiers: [], sizeExtra: { XXL: 5000 }, skus: SKUS } },
    slug: "aud-" + randomUUID().slice(0, 8), internalName: "Aud", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    status: "published", comments: [], experience: exp,
  });
  const d = (await s.getCampaignDraft(id))!;
  const key = "a" + randomUUID().replace(/-/g, "").slice(0, 10);
  await rest(`brands?id=eq.${d.brand.id}`, { method: "PATCH", body: JSON.stringify({ store_key: key }) });
  const env = { TIENDA_URL: sim.url, [`TIENDA_TOKEN_${key.toUpperCase()}`]: "tok-sim" };
  const c = (await s.getPublishedCampaign(d.slug))!;
  const policy = (await getPolicy(tiendaConfig(key, env)!, { force: true }))!;
  async function order(over: Record<string, unknown> = {}) {
    const { order: o } = await s.createOrder({
      requestId: randomUUID(), code: "LV-" + randomUUID().slice(0, 8).toUpperCase(), campaignId: c.id, brandId: c.brandId,
      priceCop: 23000, producto: "Camiseta", nombres: "Beatriz Real", telefono: "3157654321", departamento: "Antioquia",
      municipio: "Medellín", direccion: "Calle Real 1-2", complemento: "", correo: "", quantity: 1, items: [{ size: "S", color: "Negro" }],
      discountCop: 0, extrasCop: 0, totalCop: 23000,
      consent: { text: policy.texto, version: "0123456789ab", at: new Date().toISOString() }, consentStoreVersion: policy.version,
      daneCode: daneCode("Antioquia", "Medellín"), storeState: "pendiente_envio", storeSendAfter: null, ...over,
    });
    return o;
  }
  return { s, sim, env, order, c, run: (f?: typeof fetch) => processOutbox(s, { env, log: () => {}, paceMs: 0, ...(f ? { fetch: f } : {}) }) };
}

test("A10-03: si el pedido ya salió hacia la tienda, el upsell no se agrega (Live y tienda con el mismo total)", opts, async () => {
  const { s, sim, order, run } = await setup();
  try {
    const o = await order({ storeSendAfter: new Date(Date.now() + 600_000).toISOString() });
    await s.releaseOutbox(o.id); // rechazó el upsell → sale ya
    await run();
    assert.equal(await s.addUpsell(o.id, "Collar de conchitas", 12900, 900), null);
    assert.equal((await s.getOrder(o.id))!.totalCop, 23000);
    assert.equal(sim.orders.get(o.requestId)!.order.totalCOP, 23000);
  } finally {
    await sim.close();
  }
});

test("A10-01/02: suprimir un pedido en cola lo cierra: no sale a la tienda y queda por revisar", opts, async () => {
  const { s, sim, order, run, c } = await setup();
  try {
    const o = await order({ storeSendAfter: new Date(Date.now() + 600_000).toISOString() });
    assert.ok((await s.suppressSubject(c.brandId, o.code, null)) >= 1);
    await s.releaseOutbox(o.id);
    await run();
    assert.equal(sim.orders.has(o.requestId), false);
    const r = (await s.getOrder(o.id))!;
    assert.equal(r.storeState, "por_revisar");
    assert.equal(await s.retryOutbox(o.id), false); // un suprimido no se reenvía
    // Un pedido ya enviado: Live no conserva el cuerpo con los datos
    const o2 = await order({ telefono: "3150000001" });
    await run();
    const ob = (await rest(`store_outbox?order_id=eq.${o2.id}&select=body`).then((x) => x.json()))[0];
    assert.equal(ob.body, null);
  } finally {
    await sim.close();
  }
});

test("A10-05: «Reintentar» da 72 h nuevas: un fallo temporal no lo da por perdido", opts, async () => {
  const { s, sim, order, run } = await setup();
  try {
    const o = await order({ telefono: "3150000002" });
    await rest(`store_outbox?order_id=eq.${o.id}`, { method: "PATCH", body: JSON.stringify({ created_at: new Date(Date.now() - 73 * 3600_000).toISOString() }) });
    await fetch(`${sim.url}/_sim/modo`, { method: "POST", body: JSON.stringify({ caida: true }) });
    await run();
    assert.equal((await s.getOrder(o.id))!.storeState, "sin_enviar");
    assert.equal(await s.retryOutbox(o.id), true);
    await run();
    const ob = (await rest(`store_outbox?order_id=eq.${o.id}&select=attempts,done_at`).then((r) => r.json()))[0];
    assert.equal(ob.done_at, null);
    assert.equal((await s.getOrder(o.id))!.storeState, "pendiente_envio");
  } finally {
    await sim.close();
  }
});

test("A10-06: un dato fuera de rango de la tienda no detiene la consulta de estados", opts, async () => {
  const { s, sim, order, run, env } = await setup();
  try {
    const o = await order({ telefono: "3150000003" });
    await run();
    await rest(`orders?id=eq.${o.id}`, { method: "PATCH", body: JSON.stringify({ store_checked_at: "2000-01-01T00:00:00Z" }) });
    const f = (async () => new Response(JSON.stringify({ codigo: "CC-1", estado: "confirmado", totalCOP: 3000000000 }), { status: 200 })) as typeof fetch;
    // La consulta va de a 20 pedidos (otros de la base van primero): se repite hasta llegar a este. Nunca lanza.
    onlyPoll(o.id);
    let r = (await s.getOrder(o.id))!;
    for (let i = 0; i < 30 && r.storeCheckedAt?.startsWith("2000"); i++) {
      await pollStatuses(s, { env, fetch: f });
      r = (await s.getOrder(o.id))!;
    }
    assert.equal(r.status, "confirmado");
    assert.notEqual(r.storeCheckedAt?.slice(0, 4), "2000");
    assert.notEqual(r.storeTotalCop, 3000000000); // fuera de rango: no se guarda
  } finally {
    await sim.close();
  }
});

test("A10-12: «Reintentar» recrea el envío si la fila no existe", opts, async () => {
  const { s, sim, order } = await setup();
  try {
    const o = await order({ telefono: "3150000004" });
    await rest(`store_outbox?order_id=eq.${o.id}`, { method: "DELETE" });
    await rest(`orders?id=eq.${o.id}`, { method: "PATCH", body: JSON.stringify({ store_state: "sin_enviar" }) });
    assert.equal(await s.retryOutbox(o.id), true);
    assert.equal((await rest(`store_outbox?order_id=eq.${o.id}&select=order_id`).then((r) => r.json())).length, 1);
  } finally {
    await sim.close();
  }
});

test("A10-18: la URL de la tienda: https o red interna; nunca http público", async () => {
  const { allowedUrl } = await import("../src/server/tienda.ts");
  assert.ok(allowedUrl("http://api:3000"));
  assert.ok(allowedUrl("http://127.0.0.1:3901"));
  assert.ok(allowedUrl("https://tienda.example.com"));
  assert.ok(!allowedUrl("http://tienda.example.com"));
  assert.ok(!allowedUrl("ftp://api"));
});
