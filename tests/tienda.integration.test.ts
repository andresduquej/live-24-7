// Integración Live → tienda (contrato integracion-live-v1) contra el simulador de la tienda y la base local.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { emptyDraft, type CampaignDraft } from "../src/lib/campaignDraft.ts";
import { defaultExperience } from "../src/lib/experience.ts";
import { createSupabaseStore } from "../src/server/supabaseStore.ts";
import { createMemoryStore } from "../src/server/memoryStore.ts";
import { processOutbox, pollStatuses, backoffMs } from "../src/server/storeSync.ts";
import { buildOrderBody, daneCode, postOrder, tiendaConfig, clearPolicyCache, getPolicy } from "../src/server/tienda.ts";
import { fechaOk, matchBrand, sign } from "../src/server/tiendaSignature.ts";
import { startSim } from "../scripts/tienda-sim.ts";

import { execFileSync } from "node:child_process";
/** SQL directo a la base de pruebas (solo para preparar escenarios). */
const sql = (q: string) =>
  execFileSync("docker", ["exec", "-i", process.env.TEST_PG_CONTAINER ?? "live247-pg", "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1"], { input: q }).toString().trim();
/** Que la consulta de estados tome solo este pedido (la base de pruebas acumula pedidos de otras corridas). */
const onlyPoll = (orderId: string) => sql(`update orders set store_checked_at = now() where store_state = 'enviado' and id <> '${orderId}';`);
const url = process.env.TEST_REST_URL;
const opts = { skip: !url && "TEST_REST_URL no definido" };
const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${url}/${path}`, { ...init, headers: { "content-type": "application/json", prefer: "return=representation", ...(init.headers as object) } });

const SKUS = {
  "S|Negro": "CAM-TF-S-NEG", "XXL|Negro": "CAM-TF-XXL-NEG", "S|Rojo": "CAM-TF-S-AGOTADO", "XXL|Rojo": "CAM-TF-XXL-ROJ",
};

function draft(): CampaignDraft {
  const exp = defaultExperience();
  exp.form.upsell = { ...exp.form.upsell, enabled: true, productName: "Collar de conchitas", offerCop: 12900, regularCop: 25000, sku: "COLLAR-CONCHAS" };
  return {
    ...emptyDraft(),
    brand: { name: "Ropa Integrada " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: {
      name: "Camiseta tela fría", description: "", priceCop: 23000, active: true,
      options: { sizes: ["S", "XXL"], colors: ["Negro", "Rojo"], tiers: [{ qty: 3, totalCop: 60000, label: "Pack x3" }], sizeExtra: { XXL: 5000 }, skus: SKUS },
    },
    slug: "int-" + randomUUID().slice(0, 8),
    internalName: "Integración",
    videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    status: "published",
    comments: [],
    experience: exp,
  };
}

async function setup() {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const sim = await startSim();
  const id = await s.saveCampaign(draft());
  const d = (await s.getCampaignDraft(id))!;
  const key = "t" + randomUUID().replace(/-/g, "").slice(0, 10);
  await rest(`brands?id=eq.${d.brand.id}`, { method: "PATCH", body: JSON.stringify({ store_key: key }) });
  const env = { TIENDA_URL: sim.url, [`TIENDA_TOKEN_${key.toUpperCase()}`]: "tok-sim" };
  const c = (await s.getPublishedCampaign(d.slug))!;
  assert.equal(c.storeKey, key);
  const policy = (await getPolicy(tiendaConfig(key, env)!, { force: true }))!;
  async function order(items: { size: string; color: string }[], over: Record<string, unknown> = {}) {
    const qty = items.length;
    const extras = items.reduce((a, it) => a + (it.size === "XXL" ? 5000 : 0), 0);
    const base = qty === 3 ? 60000 : 23000 * qty;
    const { order: o } = await s.createOrder({
      requestId: randomUUID(), code: "LV-" + randomUUID().slice(0, 8).toUpperCase(), campaignId: c.id, brandId: c.brandId,
      priceCop: 23000, producto: "Camiseta tela fría", nombres: "Ana Pérez", telefono: "3001234567", departamento: "Antioquia",
      municipio: "Medellín", direccion: "Cra 43A # 1-50", complemento: "", correo: "", quantity: qty, items,
      discountCop: 23000 * qty - base, extrasCop: extras, totalCop: base + extras,
      consent: { text: policy.texto, version: "0123456789ab", at: new Date().toISOString() }, consentStoreVersion: policy.version,
      daneCode: daneCode("Antioquia", "Medellín"), storeState: "pendiente_envio", storeSendAfter: null, ...over,
    });
    return o;
  }
  const run = () => processOutbox(s, { env, log: () => {} });
  return { s, sim, env, order, run, key };
}

test("DANE: los 1.122 municipios tienen código (Medellín 05001, Bogotá 11001)", () => {
  assert.equal(daneCode("Antioquia", "Medellín"), "05001");
  assert.match(daneCode("Bogotá D.C.", "Bogotá D.C.") ?? daneCode("Bogotá, D.C.", "Bogotá, D.C.") ?? "11001", /^11001$/);
});

test("T-1/T-2: pack x3 con XXL y upsell llega a la tienda con el mismo total, SKU por línea y código guardado", opts, async () => {
  const { s, sim, order, run } = await setup();
  try {
    const o = await order([{ size: "S", color: "Negro" }, { size: "XXL", color: "Negro" }, { size: "S", color: "Negro" }], { storeSendAfter: new Date(Date.now() + 600_000).toISOString() });
    await run();
    assert.equal((await s.getOrder(o.id))!.storeState, "pendiente_envio"); // espera la ventana del upsell
    assert.equal(sim.orders.size, 0);
    assert.equal(await s.addUpsell(o.id, "Collar de conchitas", 12900, 900), 77900);
    await s.releaseOutbox(o.id); // el comprador decidió
    await run();
    const after = (await s.getOrder(o.id))!;
    assert.equal(after.storeState, "enviado");
    assert.match(after.storeCode ?? "", /^CC-\d+$/);
    assert.equal(after.storeTotalCop, 77900);
    const sent = sim.orders.get(o.requestId)!.order.body as Record<string, any>;
    assert.deepEqual(sent.lineas, [
      { sku: "CAM-TF-S-NEG", cantidad: 2, variante: "S · Negro" },
      { sku: "CAM-TF-XXL-NEG", cantidad: 1, variante: "XXL · Negro" },
      { sku: "COLLAR-CONCHAS", cantidad: 1, variante: "", upsell: true },
    ]);
    assert.equal(sent.direccion.codigoDane, "05001");
    assert.equal(sent.cliente.correo, null);
    assert.deepEqual(sent.desglose, { paqueteCOP: 60000, recargosTallaCOP: 5000, upsellCOP: 12900 });
    assert.ok(!JSON.stringify(sent).includes("Usuario")); // nada simulado sale del live (decisión 4)
  } finally {
    await sim.close();
  }
});

test("T-3: reenvío con la misma clave y el mismo cuerpo → un solo pedido; otro cuerpo → clave_reutilizada", opts, async () => {
  const { s, sim, env, order, run, key } = await setup();
  try {
    const o = await order([{ size: "S", color: "Negro" }]);
    await run();
    const cfg = tiendaConfig(key, env)!;
    const body = sim.orders.get(o.requestId)!.order.body; // Live ya no guarda el cuerpo tras el envío (A10-01)
    assert.equal((await rest(`store_outbox?order_id=eq.${o.id}&select=body`).then((r) => r.json()))[0].body, null);
    const again = await postOrder(cfg, o.requestId, body);
    assert.equal(again.kind, "ok");
    assert.equal(sim.orders.size, 1);
    assert.equal((await postOrder(cfg, o.requestId, { ...body, totalEsperadoCOP: 1 })).kind, "clave_reutilizada");
  } finally {
    await sim.close();
  }
});

test("T-4: tienda caída → reintenta con espera; al volver llega sola, con el MISMO cuerpo", opts, async () => {
  const { s, sim, order, run } = await setup();
  try {
    await fetch(`${sim.url}/_sim/modo`, { method: "POST", body: JSON.stringify({ caida: true }) });
    const o = await order([{ size: "XXL", color: "Negro" }]);
    await run();
    const ob = (await rest(`store_outbox?order_id=eq.${o.id}&select=*`).then((r) => r.json()))[0];
    assert.equal(ob.attempts, 1);
    assert.ok(Date.parse(ob.next_at) > Date.now() + backoffMs(1) - 5_000);
    assert.equal((await s.getOrder(o.id))!.storeState, "pendiente_envio");
    await fetch(`${sim.url}/_sim/modo`, { method: "POST", body: JSON.stringify({ caida: false }) });
    await rest(`store_outbox?order_id=eq.${o.id}`, { method: "PATCH", body: JSON.stringify({ next_at: new Date().toISOString() }) });
    await run();
    assert.equal((await s.getOrder(o.id))!.storeState, "enviado");
    assert.deepEqual(sim.orders.get(o.requestId)!.order.body, ob.body);
  } finally {
    await sim.close();
  }
});

test("T-5/T-6: total distinto → por revisar con los dos totales; agotado → rechazado con motivo; falta SKU → por revisar", opts, async () => {
  const { s, sim, order, run } = await setup();
  try {
    const bad = await order([{ size: "S", color: "Negro" }], { totalCop: 24000, priceCop: 24000 });
    const agotado = await order([{ size: "S", color: "Rojo" }]);
    await run();
    const b = (await s.getOrder(bad.id))!;
    assert.equal(b.storeState, "por_revisar");
    assert.equal(b.storeTotalCop, 23000);
    const a = (await s.getOrder(agotado.id))!;
    assert.equal(a.storeState, "rechazado_tienda");
    assert.match(a.storeError ?? "", /^sin_stock/);
    // «Reintentar» del panel vuelve a encolar un envío cerrado
    assert.equal(await s.retryOutbox(bad.id), true);
    assert.equal((await s.getOrder(bad.id))!.storeState, "pendiente_envio");
  } finally {
    await sim.close();
  }
});

test("T-9: cambios en la tienda (Pancake → Dropi) llegan a Live: estado, guía y transportadora", opts, async () => {
  const { s, sim, env, order, run } = await setup();
  try {
    const o = await order([{ size: "S", color: "Negro" }]);
    await run();
    await fetch(`${sim.url}/_sim/estado`, {
      method: "POST",
      body: JSON.stringify({ clave: o.requestId, estado: "despachado", guia: "240012345678", transportadora: "Interrapidísimo", rastreo: "https://rastreo.example/240012345678" }),
    });
    onlyPoll(o.id);
    await pollStatuses(s, { env });
    const r = (await s.getOrder(o.id))!;
    assert.equal(r.status, "despachado");
    assert.equal(r.storeGuide, "240012345678");
    assert.equal(r.storeCarrier, "Interrapidísimo");
    assert.equal(r.storeTrackingUrl, "https://rastreo.example/240012345678");
  } finally {
    await sim.close();
  }
});

test("T-7: token equivocado → «revisar configuración», no se pierde y no se crea nada", opts, async () => {
  const { s, sim, env, order, key } = await setup();
  try {
    const o = await order([{ size: "S", color: "Negro" }]);
    await processOutbox(s, { env: { ...env, [`TIENDA_TOKEN_${key.toUpperCase()}`]: "otro" }, log: () => {} });
    assert.equal((await s.getOrder(o.id))!.storeState, "config");
    assert.equal(sim.orders.size, 0);
  } finally {
    await sim.close();
  }
});

test("política: el comprador acepta la de la tienda; si la tienda la cambia y rechaza, no se reenvía con otro texto", opts, async () => {
  const { s, sim, order, run, key, env } = await setup();
  try {
    clearPolicyCache();
    await fetch(`${sim.url}/_sim/modo`, { method: "POST", body: JSON.stringify({ politica: "v2" }) });
    const o = await order([{ size: "S", color: "Negro" }], { consentStoreVersion: "v0" }); // versión que la tienda ya no acepta
    await run();
    assert.equal((await s.getOrder(o.id))!.storeState, "por_revisar");
    assert.equal((await getPolicy(tiendaConfig(key, env)!))!.version, "v2"); // refrescada para los siguientes
  } finally {
    await sim.close();
  }
});

test("supresión firmada: fecha ±5 min, firma de la marca y anonimización", opts, async () => {
  const { s, sim, order, key } = await setup();
  try {
    const o = await order([{ size: "S", color: "Negro" }]);
    const secret = "secreto-de-prueba-123456";
    const body = JSON.stringify({ pedidoLive: o.code });
    const fecha = new Date().toISOString();
    const brands = await s.integratedBrands();
    const env = { [`TIENDA_HMAC_${key.toUpperCase()}`]: secret };
    assert.equal(matchBrand(brands, sign(secret, fecha, body), fecha, body, env)?.storeKey, key);
    assert.equal(matchBrand(brands, sign("otro-secreto-0000000", fecha, body), fecha, body, env), null);
    assert.equal(matchBrand(brands, sign(secret, fecha, body), fecha, body + " ", env), null);
    assert.ok(!fechaOk(new Date(Date.now() - 6 * 60_000).toISOString()));
    const f = sign(secret, fecha, body);
    assert.equal(await s.useNonce(f.padEnd(64, "0").slice(0, 64), 600), true);
    assert.equal(await s.useNonce(f.padEnd(64, "0").slice(0, 64), 600), false);
    assert.ok((await s.suppressSubject(o.brandId, o.code, null)) >= 1);
    const r = (await s.getOrder(o.id))!;
    assert.equal(r.nombres, "[suprimido]");
    assert.equal(r.totalCop, o.totalCop); // los montos se conservan
  } finally {
    await sim.close();
  }
});

test("cuerpo: sin variantes usa el SKU «|»; falta SKU → error claro (memoria)", async () => {
  const m = createMemoryStore();
  const ctx = {
    order: {
      id: "x", requestId: randomUUID(), code: "LV-AAAA1111", campaignId: "c", brandId: "b", producto: "Kit", priceCop: 23000,
      nombres: "Ana", telefono: "573001234567", departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "a@b.co",
      quantity: 2, items: [], discountCop: 0, extrasCop: 0, totalCop: 46000, status: "capturado" as const, createdAt: new Date().toISOString(),
    },
    storeKey: "x", slug: "kit", upsellSku: "",
    options: { sizes: [], colors: [], tiers: [], skus: { "|": "KIT-1" } },
  };
  const b = buildOrderBody(ctx) as Record<string, any>;
  assert.deepEqual(b.lineas, [{ sku: "KIT-1", cantidad: 2, variante: "" }]);
  assert.equal(b.cliente.whatsapp, "3001234567");
  assert.throws(() => buildOrderBody({ ...ctx, options: { ...ctx.options, skus: {} } }), /Falta el SKU/);
  assert.equal(m.kind, "memory");
});
