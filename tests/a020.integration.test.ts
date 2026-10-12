// Regresión de la auditoría A-020 (supresiones, códigos de pedido y reintentos).
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
const { emptyDraft } = await import(`../src/lib/campaignDraft.ts`);
const { defaultExperience } = await import(`../src/lib/experience.ts`);
const { createSupabaseStore } = await import(`../src/server/supabaseStore.ts`);
const { createMemoryStore } = await import(`../src/server/memoryStore.ts`);
const { processOutbox } = await import(`../src/server/storeSync.ts`);
const { tiendaConfig, getPolicy, daneCode } = await import(`../src/server/tienda.ts`);
const { startSim } = await import(`../scripts/tienda-sim.ts`);

const url = process.env.TEST_REST_URL!;
const opts = { skip: !url && "TEST_REST_URL no definido" };
const sql = (q: string) =>
  execFileSync("docker", ["exec", "-i", process.env.TEST_PG_CONTAINER ?? "live247-pg", "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1"], { input: q }).toString().trim();
const SKUS = { "S|Negro": "CAM-TF-S-NEG" };
const code = () => "LV-" + randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
const phone = () => "31" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
const consent = { text: "Autorizo el tratamiento de mis datos personales.", version: "0123456789ab", at: new Date().toISOString() };

/** Marca integrada con la tienda simulada y un helper para crear pedidos «pendiente_envio» (base de pruebas). */
async function setup() {
  const s = createSupabaseStore({ restUrl: url, key: "local" });
  const sim = await startSim({ port: 0 });
  const id = await s.saveCampaign({
    ...emptyDraft(), brand: { name: "A18 " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: ["S"], colors: ["Negro"], tiers: [], sizeExtra: {}, skus: SKUS } },
    slug: "a18-" + randomUUID().slice(0, 8), internalName: "A18", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    status: "published", comments: [], experience: defaultExperience(),
  });
  const d = (await s.getCampaignDraft(id))!;
  const key = "q" + randomUUID().replace(/-/g, "").slice(0, 10);
  sql(`update brands set store_key = '${key}' where id = '${d.brand.id}';`);
  const env = { TIENDA_URL: sim.url, [`TIENDA_TOKEN_${key.toUpperCase()}`]: "tok-sim" };
  const c = (await s.getPublishedCampaign(d.slug))!;
  const policy = (await getPolicy(tiendaConfig(key, env)!, { force: true }))!;
  async function order(over: Record<string, unknown> = {}) {
    const { order: o } = await s.createOrder({
      requestId: randomUUID(), code: code(), campaignId: c.id, brandId: c.brandId,
      priceCop: 23000, producto: "Camiseta", nombres: "Titular Real", telefono: phone(), departamento: "Antioquia",
      municipio: "Medellín", direccion: "Calle Real 1-2", complemento: "", correo: "", quantity: 1, items: [{ size: "S", color: "Negro" }],
      discountCop: 0, extrasCop: 0, totalCop: 23000,
      consent: { ...consent, text: policy.texto }, consentStoreVersion: policy.version,
      // Envío diferido: así el ciclo de OTROS archivos de prueba (que corren a la vez) no toma estos pedidos (L-15).
      daneCode: daneCode("Antioquia", "Medellín"), storeState: "pendiente_envio", storeSendAfter: new Date(Date.now() + 86_400_000).toISOString(), ...over,
    });
    return o;
  }
  /** Toma el envío de ESTE pedido como lo haría un ciclo (sin tocar los de otras pruebas). */
  const claim = (orderId: string, owner: string) =>
    sql(`with u as (update store_outbox set locked_by = '${owner}', locked_until = now() + interval '2 minutes' where order_id = '${orderId}' and done_at is null returning order_id) select order_id from u;`);
  return { s, sim, env, c, order, claim, brandId: c.brandId };
}


/** Marca integrada en memoria y un creador de pedidos «pendiente_envio». */
async function memSetup(tag: string) {
  const m = createMemoryStore();
  const slug = tag + "-" + randomUUID().slice(0, 8);
  await m.saveCampaign({
    ...emptyDraft(), brand: { name: tag.toUpperCase() + " " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: [], colors: [], tiers: [], sizeExtra: {}, skus: {} } },
    slug, internalName: tag, videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", status: "published", comments: [], experience: defaultExperience(),
  });
  const c = (await m.getPublishedCampaign(slug))!;
  m.setBrandStoreKey(c.brandId, tag.replace(/[^a-z0-9_]/g, ""));
  const mk = async (over: Record<string, unknown> = {}) => (await m.createOrder({
    requestId: randomUUID(), code: code(), campaignId: c.id, brandId: c.brandId, priceCop: 23000, producto: "Camiseta", nombres: "Titular",
    telefono: phone(), departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "", quantity: 1, items: [],
    discountCop: 0, extrasCop: 0, totalCop: 23000, consent, storeState: "pendiente_envio", storeSendAfter: null, ...over,
  })).order;
  return { m, c, mk };
}
const sig = () => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");

test("A20-02: si la tienda pide suprimir un pedido, Live le reenvía los otros pedidos del mismo celular que también suprimió", opts, async () => {
  const t = await setup();
  try {
    const p = phone();
    const a = await t.order({ telefono: p }), b = await t.order({ telefono: p }), c = await t.order({ telefono: p });
    assert.notEqual(await t.s.suppressSigned(sig(), 600, t.brandId, a.code, null), null);
    assert.equal(sql(`select count(*) from orders where id in ('${a.id}', '${b.id}', '${c.id}') and suppressed_at is not null`), "3");
    // B y C se le reenvían; A no, porque la tienda fue la que lo pidió.
    assert.equal(sql(`select coalesce(string_agg(pedido_live, ',' order by pedido_live), '-') from store_suppressions where brand_id = '${t.brandId}' and state = 'pendiente' and kind = 'pedido'`), [b.code, c.code].sort().join(","));
  } finally {
    await t.sim.close();
  }
});

test("A20-02 (memoria): si la tienda pide suprimir un pedido, se le reenvían los otros del mismo celular", async () => {
  const { m, c, mk } = await memSetup("a20b");
  const p = phone();
  const a = await mk({ telefono: p }), b = await mk({ telefono: p });
  assert.notEqual(await m.suppressSigned("e".repeat(64), 600, c.brandId, a.code, null), null);
  const pend = (await m.listSuppressions(500)).filter((x) => x.brandId === c.brandId && x.kind === "pedido" && x.state === "pendiente").map((x) => x.subject);
  assert.deepEqual(pend, [b.code]);
});

// Al azar para no chocar con códigos que ya existen (la columna es única): así solo puede fallar por la forma.
const hex = () => randomUUID().replace(/-/g, "");
const badCodes = () => [
  "LV-" + hex().slice(0, 8).toLowerCase().replace(/^[0-9]/, "a"), // minúsculas
  "LV-" + hex().slice(0, 7).toUpperCase(), // 7 caracteres
  "LV-" + hex().slice(0, 9).toUpperCase(), // 9 caracteres
  "lv-" + hex().slice(0, 8).toUpperCase(), // prefijo en minúscula
  "LV-G" + hex().slice(0, 7).toUpperCase(), // letra que no es hexadecimal
  "LV-" + hex().slice(0, 3).toUpperCase(), // corto
];

test("A20-03: la base solo acepta pedidos con el código que Live emite (LV- + 8 hexadecimales en mayúscula)", opts, async () => {
  const t = await setup();
  try {
    for (const bad of badCodes()) await assert.rejects(t.order({ code: bad }), Error, bad);
    assert.ok((await t.order()).id); // el código normal sigue entrando
  } finally {
    await t.sim.close();
  }
});

test("A20-03 (memoria): solo acepta pedidos con el código que Live emite", async () => {
  const { mk } = await memSetup("a20c");
  for (const bad of badCodes()) await assert.rejects(mk({ code: bad }), Error, bad);
  assert.ok((await mk()).id);
});

test("A20-05: «Reintentar» no toca un envío en curso (arriendo vigente); con el arriendo vencido sí lo reabre", opts, async () => {
  const t = await setup();
  try {
    const owner = randomUUID();
    const o = await t.order();
    assert.equal(t.claim(o.id, owner), o.id); // un ciclo lo tomó y lo está enviando
    assert.equal(await t.s.retryOutbox(o.id), false);
    assert.equal(sql(`select coalesce(locked_by::text, '-') from store_outbox where order_id = '${o.id}'`), owner); // el arriendo sigue intacto
    sql(`update store_outbox set locked_until = now() - interval '1 second' where order_id = '${o.id}'`);
    assert.equal(await t.s.retryOutbox(o.id), true);
    assert.equal(sql(`select coalesce(locked_by::text, '-') || '|' || (done_at is null) from store_outbox where order_id = '${o.id}'`), "-|true");
    // Que no lo tome el ciclo de otros archivos de prueba (L-15).
    sql(`update store_outbox set next_at = now() + interval '1 day' where order_id = '${o.id}'`);
  } finally {
    await t.sim.close();
  }
});

test("A20-05 (memoria): «Reintentar» no toca un envío en curso; con el arriendo vencido sí", async () => {
  const { m, mk } = await memSetup("a20r");
  const o = await mk();
  await m.claimOutbox(10, 120, "w1");
  assert.equal(await m.retryOutbox(o.id), false);
  assert.equal(await m.outboxStillMine(o.id, "w1"), true); // el ciclo sigue siendo el dueño
  const o2 = await mk();
  await m.claimOutbox(10, 0, "w2"); // arriendo de 0 s: vence en el acto
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await m.retryOutbox(o2.id), true);
});
