// Regresión de la auditoría A-018 (supresiones y envío de pedidos a la tienda).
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

test("A18-01: barrera justo antes de enviar: si una supresión cerró el envío mientras se preparaba, el pedido no sale", async () => {
  let posts = 0;
  const finished: unknown[] = [];
  const store = {
    claimOutbox: async () => [{ orderId: "o1", brandId: "b1", body: { cliente: "datos originales" }, attempts: 0, createdAt: new Date().toISOString(), retryFrom: null }],
    integrationContext: async () => ({ order: { suppressedAt: null, requestId: randomUUID() }, storeKey: "a18", slug: "x", options: {}, upsellSku: "" }),
    outboxStillMine: async () => false, // la supresión llegó después de leer el pedido
    updateStoreFields: async () => {},
    finishOutbox: async (...a: unknown[]) => void finished.push(a),
  };
  const f = (async () => (posts++, new Response(JSON.stringify({ ok: true }), { status: 201 }))) as unknown as typeof fetch;
  await processOutbox(store as never, { env: { TIENDA_URL: "http://api:3000", TIENDA_TOKEN_A18: "tok" }, fetch: f, paceMs: 0, log: () => {} });
  assert.equal(posts, 0);
});

test("A18-01 (memoria): la supresión invalida el arriendo del envío: no se vuelve a guardar el cuerpo y la barrera lo detiene", async () => {
  const m = createMemoryStore();
  const slug = "a18m-" + randomUUID().slice(0, 8);
  await m.saveCampaign({
    ...emptyDraft(), brand: { name: "A18M " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: [], colors: [], tiers: [], sizeExtra: {}, skus: {} } },
    slug, internalName: "A18M", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", status: "published", comments: [], experience: defaultExperience(),
  });
  const c = (await m.getPublishedCampaign(slug))!;
  const mk = async () => (await m.createOrder({
    requestId: randomUUID(), code: code(), campaignId: c.id, brandId: c.brandId, priceCop: 23000, producto: "Camiseta", nombres: "Titular",
    telefono: phone(), departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "", quantity: 1, items: [],
    discountCop: 0, extrasCop: 0, totalCop: 23000, consent, storeState: "pendiente_envio", storeSendAfter: null,
  })).order;
  const o1 = await mk(), o2 = await mk();
  const rows = await m.claimOutbox(10, 120, "w1");
  assert.deepEqual(rows.map((r) => r.orderId).sort(), [o1.id, o2.id].sort());
  await m.suppressSubject(c.brandId, o1.code, null);
  assert.equal(await m.freezeOutboxBody(o1.id, { cliente: "datos originales" }, "w1"), null);
  assert.equal(await m.outboxStillMine(o1.id, "w1"), false);
  assert.equal(await m.outboxStillMine(o2.id, "w1"), true); // el otro sigue siendo de este ciclo
});

test("A18-01: en la base, la supresión invalida el arriendo: no se vuelve a guardar el cuerpo y la barrera detiene el envío", opts, async () => {
  const t = await setup();
  try {
    const owner = randomUUID();
    // (a) Tomado, aún sin cuerpo congelado: llega la supresión y después el ciclo intenta congelar los datos originales.
    const o1 = await t.order();
    assert.equal(t.claim(o1.id, owner), o1.id);
    await t.s.suppressSubject(t.brandId, o1.code, null);
    assert.equal(await t.s.freezeOutboxBody(o1.id, { cliente: "datos originales" }, owner), null);
    assert.equal(sql(`select coalesce(body::text, '-') || '|' || coalesce(locked_by::text, '-') || '|' || (done_at is not null) from store_outbox where order_id = '${o1.id}'`), "-|-|true");
    assert.equal(await t.s.outboxStillMine(o1.id, owner), false);
    // (b) Tomado y con el cuerpo ya congelado (reintento): la supresión llega antes del POST → la barrera lo detiene.
    const o2 = await t.order();
    assert.equal(t.claim(o2.id, owner), o2.id);
    assert.ok(await t.s.freezeOutboxBody(o2.id, { cliente: "datos originales" }, owner));
    assert.equal(await t.s.outboxStillMine(o2.id, owner), true);
    await t.s.suppressSubject(t.brandId, o2.code, null);
    assert.equal(await t.s.outboxStillMine(o2.id, owner), false);
    assert.equal(sql(`select coalesce(body::text, '-') from store_outbox where order_id = '${o2.id}'`), "-");
  } finally {
    await t.sim.close();
  }
});

test("A18-02 (memoria): la supresión firmada exige el código que Live emite (LV- + 8 hex) o un celular válido, sin gastar la firma", async () => {
  const m = createMemoryStore();
  const b = randomUUID();
  await assert.rejects(m.suppressSigned("a".repeat(64), 600, b, "LV-ABCD", null));
  await assert.rejects(m.suppressSigned("b".repeat(64), 600, b, null, "999993000000005"));
  assert.notEqual(await m.suppressSigned("a".repeat(64), 600, b, code(), null), null);
  assert.notEqual(await m.suppressSigned("b".repeat(64), 600, b, null, "573001112233"), null);
});

test("A18-02: en la base, suppress_signed valida el titular antes de gastar la firma", opts, async () => {
  const t = await setup();
  try {
    const s1 = randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), s2 = s1.split("").reverse().join("");
    await assert.rejects(t.s.suppressSigned(s1, 600, t.brandId, "LV-ABCD", null));
    await assert.rejects(t.s.suppressSigned(s2, 600, t.brandId, null, "999993000000005"));
    assert.notEqual(await t.s.suppressSigned(s1, 600, t.brandId, code(), null), null); // la firma no quedó gastada
    assert.notEqual(await t.s.suppressSigned(s2, 600, t.brandId, null, phone()), null);
  } finally {
    await t.sim.close();
  }
});

test("A18-04: lo que Live suprime es lo que la tienda recibe: por correo o por pedido, se reenvía cada pedido del mismo titular (mismo celular)", opts, async () => {
  const t = await setup();
  try {
    const pend = () => sql(`select coalesce(string_agg(pedido_live, ',' order by pedido_live), '-') from store_suppressions where brand_id = '${t.brandId}' and state = 'pendiente' and kind = 'pedido'`);
    // Por correo: A tiene el correo pedido; B es del mismo celular con otro correo → Live suprime los dos y reenvía los dos.
    const p1 = phone(), mail = `a18-${randomUUID().slice(0, 6)}@ejemplo.co`;
    const a = await t.order({ telefono: p1, correo: mail }), b = await t.order({ telefono: p1, correo: `otro-${randomUUID().slice(0, 6)}@ejemplo.co` });
    await t.s.suppressEmail(t.brandId, mail);
    assert.equal(sql(`select count(*) from orders where id in ('${a.id}', '${b.id}') and suppressed_at is not null`), "2");
    assert.equal(pend(), [a.code, b.code].sort().join(","));
    // Por pedido: C y D del mismo celular → se reenvían los dos; pedirlo otra vez por D no duplica.
    const p2 = phone();
    const c = await t.order({ telefono: p2 }), d = await t.order({ telefono: p2 });
    await t.s.suppressDirect(t.brandId, c.code, null);
    await t.s.suppressDirect(t.brandId, d.code, null);
    assert.equal(pend(), [a.code, b.code, c.code, d.code].sort().join(","));
  } finally {
    await t.sim.close();
  }
});

test("A18-04 (memoria): por correo o por pedido, se reenvía cada pedido del mismo titular (mismo celular)", async () => {
  const m = createMemoryStore();
  const slug = "a18n-" + randomUUID().slice(0, 8);
  await m.saveCampaign({
    ...emptyDraft(), brand: { name: "A18N " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: [], colors: [], tiers: [], sizeExtra: {}, skus: {} } },
    slug, internalName: "A18N", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", status: "published", comments: [], experience: defaultExperience(),
  });
  const c = (await m.getPublishedCampaign(slug))!;
  m.setBrandStoreKey(c.brandId, "a18n");
  const mk = async (telefono: string, correo = "") => (await m.createOrder({
    requestId: randomUUID(), code: code(), campaignId: c.id, brandId: c.brandId, priceCop: 23000, producto: "Camiseta", nombres: "Titular",
    telefono, departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo, quantity: 1, items: [],
    discountCop: 0, extrasCop: 0, totalCop: 23000, consent,
  })).order;
  const p1 = phone(), mail = `a18m-${randomUUID().slice(0, 6)}@ejemplo.co`;
  const a = await mk(p1, mail), b = await mk(p1, "otro@ejemplo.co");
  await m.suppressEmail(c.brandId, mail);
  const p2 = phone();
  const x = await mk(p2), y = await mk(p2);
  await m.suppressDirect(c.brandId, x.code, null);
  await m.suppressDirect(c.brandId, y.code, null);
  const pend = (await m.listSuppressions(200)).filter((r) => r.brandId === c.brandId && r.state === "pendiente" && r.kind === "pedido").map((r) => r.subject).sort();
  assert.deepEqual(pend, [a.code, b.code, x.code, y.code].sort());
});
