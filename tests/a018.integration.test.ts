// Regresión de las auditorías A-018 y A-019 (supresiones y envío de pedidos a la tienda).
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

test("A19-01: la barrera exige el arriendo vigente y lo renueva; con el arriendo vencido no se congela ni se envía", opts, async () => {
  const t = await setup();
  try {
    const owner = randomUUID();
    // Vencido: el ciclo quedó suspendido más de LEASE_SECONDS y nadie lo volvió a tomar todavía.
    const o1 = await t.order();
    assert.equal(t.claim(o1.id, owner), o1.id);
    sql(`update store_outbox set locked_until = now() - interval '1 minute' where order_id = '${o1.id}'`);
    assert.equal(await t.s.freezeOutboxBody(o1.id, { cliente: "datos" }, owner), null);
    assert.equal(await t.s.outboxStillMine(o1.id, owner), false);
    // Vigente: pasa y queda renovado para el envío (otro ciclo no lo puede tomar mientras viaja).
    const o2 = await t.order();
    assert.equal(t.claim(o2.id, owner), o2.id);
    sql(`update store_outbox set locked_until = now() + interval '5 seconds' where order_id = '${o2.id}'`);
    assert.equal(await t.s.outboxStillMine(o2.id, owner), true);
    assert.equal(sql(`select locked_until > now() + interval '60 seconds' from store_outbox where order_id = '${o2.id}'`), "t");
  } finally {
    await t.sim.close();
  }
});

test("A19-01 (memoria): con el arriendo vencido la barrera y el congelado fallan", async () => {
  const m = createMemoryStore();
  const slug = "a19m-" + randomUUID().slice(0, 8);
  await m.saveCampaign({
    ...emptyDraft(), brand: { name: "A19M " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: [], colors: [], tiers: [], sizeExtra: {}, skus: {} } },
    slug, internalName: "A19M", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", status: "published", comments: [], experience: defaultExperience(),
  });
  const c = (await m.getPublishedCampaign(slug))!;
  const { order: o } = await m.createOrder({
    requestId: randomUUID(), code: code(), campaignId: c.id, brandId: c.brandId, priceCop: 23000, producto: "Camiseta", nombres: "Titular",
    telefono: phone(), departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "", quantity: 1, items: [],
    discountCop: 0, extrasCop: 0, totalCop: 23000, consent, storeState: "pendiente_envio", storeSendAfter: null,
  });
  await m.claimOutbox(10, 0, "w1"); // arriendo de 0 s: vence en el acto
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await m.freezeOutboxBody(o.id, { cliente: "datos" }, "w1"), null);
  assert.equal(await m.outboxStillMine(o.id, "w1"), false);
});

test("A19-02: un pedido suprimido no se vuelve a consultar en la tienda ni recupera guía o rastreo", opts, async () => {
  const t = await setup();
  try {
    const o = await t.order();
    // Ya enviado a la tienda y sin consultar (como lo deja el ciclo).
    sql(`update orders set store_state = 'enviado', store_guide = 'G-1', store_tracking_url = 'https://rastreo.example/1', store_checked_at = null where id = '${o.id}'`);
    assert.ok((await t.s.ordersToPoll(50)).some((x) => x.id === o.id)); // control: antes de suprimir sí se consulta
    await t.s.suppressSubject(t.brandId, o.code, null);
    assert.ok(!(await t.s.ordersToPoll(50)).some((x) => x.id === o.id));
    // Defensa en la base: aunque algo intente escribirlos, un pedido suprimido no recupera guía ni rastreo (el estado sí).
    await t.s.updateStoreFields(o.id, { storeGuide: "G-2", storeTrackingUrl: "https://rastreo.example/2", storeStatus: "en_transito" });
    assert.equal(sql(`select coalesce(store_guide, '-') || '|' || coalesce(store_tracking_url, '-') || '|' || coalesce(store_status, '-') || '|' || nombres from orders where id = '${o.id}'`), "-|-|en_transito|[suprimido]");
  } finally {
    await t.sim.close();
  }
});

test("A19-02 (memoria): un pedido suprimido no se vuelve a consultar ni recupera guía o rastreo", async () => {
  const m = createMemoryStore();
  const slug = "a19p-" + randomUUID().slice(0, 8);
  await m.saveCampaign({
    ...emptyDraft(), brand: { name: "A19P " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: [], colors: [], tiers: [], sizeExtra: {}, skus: {} } },
    slug, internalName: "A19P", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", status: "published", comments: [], experience: defaultExperience(),
  });
  const c = (await m.getPublishedCampaign(slug))!;
  m.setBrandStoreKey(c.brandId, "a19p");
  const { order: o } = await m.createOrder({
    requestId: randomUUID(), code: code(), campaignId: c.id, brandId: c.brandId, priceCop: 23000, producto: "Camiseta", nombres: "Titular",
    telefono: phone(), departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "", quantity: 1, items: [],
    discountCop: 0, extrasCop: 0, totalCop: 23000, consent,
  });
  await m.updateStoreFields(o.id, { storeState: "enviado", storeGuide: "G-1", storeTrackingUrl: "https://rastreo.example/1" });
  assert.ok((await m.ordersToPoll(50)).some((x) => x.id === o.id));
  await m.suppressSubject(c.brandId, o.code, null);
  assert.ok(!(await m.ordersToPoll(50)).some((x) => x.id === o.id));
  await m.updateStoreFields(o.id, { storeGuide: "G-2", storeTrackingUrl: "https://rastreo.example/2", storeStatus: "en_transito" });
  const after = (await m.getOrder(o.id))!;
  assert.deepEqual([after.storeGuide ?? null, after.storeTrackingUrl ?? null, after.storeStatus], [null, null, "en_transito"]);
});

test("A19-03: si al suprimir había un envío en curso, el aviso a la tienda espera a que venza ese envío (llega después del pedido)", opts, async () => {
  const t = await setup();
  try {
    const owner = randomUUID();
    const sig = () => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
    const inFlight = async (id: string) => {
      assert.equal(t.claim(id, owner), id);
      assert.ok(await t.s.freezeOutboxBody(id, { cliente: "datos" }, owner));
      assert.equal(await t.s.outboxStillMine(id, owner, 300), true); // pasó la barrera: el POST puede ir viajando
    };
    const row = (c: string) => sql(`select count(*) || '|' || coalesce(bool_and(next_at > now() + interval '200 seconds')::text, '-') from store_suppressions where brand_id = '${t.brandId}' and pedido_live = '${c}' and state = 'pendiente'`);
    // Pedida a Live, con el envío en curso → el reenvío espera a que venza el arriendo.
    const o1 = await t.order();
    await inFlight(o1.id);
    await t.s.suppressDirect(t.brandId, o1.code, null);
    assert.equal(row(o1.code), "1|true");
    // Pedida a Live, sin envío en curso → sale de inmediato, como antes.
    const o2 = await t.order();
    await t.s.suppressDirect(t.brandId, o2.code, null);
    assert.equal(row(o2.code), "1|false");
    // Pedida por la tienda, con el pedido en camino → Live le devuelve la supresión de ESE pedido cuando venza el envío.
    const o3 = await t.order();
    await inFlight(o3.id);
    assert.notEqual(await t.s.suppressSigned(sig(), 600, t.brandId, o3.code, null), null);
    assert.equal(row(o3.code), "1|true");
    // Pedida por la tienda, sin envío en curso → no se le devuelve nada (ella ya lo sabe).
    const o4 = await t.order();
    assert.notEqual(await t.s.suppressSigned(sig(), 600, t.brandId, o4.code, null), null);
    assert.equal(row(o4.code), "0|-");
  } finally {
    await t.sim.close();
  }
});

test("A19-03 (memoria): si al suprimir había un envío en curso, el aviso a la tienda espera a que venza ese envío", async () => {
  const m = createMemoryStore();
  const slug = "a19r-" + randomUUID().slice(0, 8);
  await m.saveCampaign({
    ...emptyDraft(), brand: { name: "A19R " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: [], colors: [], tiers: [], sizeExtra: {}, skus: {} } },
    slug, internalName: "A19R", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", status: "published", comments: [], experience: defaultExperience(),
  });
  const c = (await m.getPublishedCampaign(slug))!;
  m.setBrandStoreKey(c.brandId, "a19r");
  const mk = async () => (await m.createOrder({
    requestId: randomUUID(), code: code(), campaignId: c.id, brandId: c.brandId, priceCop: 23000, producto: "Camiseta", nombres: "Titular",
    telefono: phone(), departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "", quantity: 1, items: [],
    discountCop: 0, extrasCop: 0, totalCop: 23000, consent, storeState: "pendiente_envio", storeSendAfter: null,
  })).order;
  const o1 = await mk(), o2 = await mk();
  await m.claimOutbox(10, 120, "w1"); // toma los dos; solo o1 llega a congelar el cuerpo y pasar la barrera
  assert.ok(await m.freezeOutboxBody(o1.id, { cliente: "datos" }, "w1"));
  assert.equal(await m.outboxStillMine(o1.id, "w1", 300), true);
  await m.suppressDirect(c.brandId, o1.code, null);
  await m.suppressDirect(c.brandId, o2.code, null);
  const ready = (await m.claimSuppressions(50, 60, randomUUID())).map((x) => x.pedidoLive);
  assert.ok(ready.includes(o2.code)); // sin envío en curso: sale ya
  assert.ok(!ready.includes(o1.code)); // con envío en curso: espera
  const subjects = async () => (await m.listSuppressions(500)).filter((x) => x.brandId === c.brandId && x.kind === "pedido").map((x) => x.subject);
  assert.ok((await subjects()).includes(o1.code));
  const o3 = await mk(), o4 = await mk();
  await m.claimOutbox(10, 120, "w2");
  assert.ok(await m.freezeOutboxBody(o3.id, { cliente: "datos" }, "w2"));
  assert.equal(await m.outboxStillMine(o3.id, "w2", 300), true);
  assert.notEqual(await m.suppressSigned("c".repeat(64), 600, c.brandId, o3.code, null), null);
  assert.notEqual(await m.suppressSigned("d".repeat(64), 600, c.brandId, o4.code, null), null);
  assert.ok((await subjects()).includes(o3.code)); // pedida por la tienda con el pedido en camino → se le devuelve
  assert.ok(!(await subjects()).includes(o4.code));
});

test("A19-04: la supresión por correo cuenta todos los pedidos que suprimió (también los del mismo celular con otro correo)", opts, async () => {
  const t = await setup();
  try {
    const p = phone(), mail = `a19-${randomUUID().slice(0, 6)}@ejemplo.co`;
    await t.order({ telefono: p, correo: mail });
    await t.order({ telefono: p, correo: `otro-${randomUUID().slice(0, 6)}@ejemplo.co` }); // mismo celular, otro correo
    await t.order({ correo: mail }); // otro celular, mismo correo
    assert.equal((await t.s.suppressEmail(t.brandId, mail)).pedidos, 3);
  } finally {
    await t.sim.close();
  }
});

test("A19-04 (memoria): la supresión por correo cuenta todos los pedidos que suprimió", async () => {
  const m = createMemoryStore();
  const slug = "a19e-" + randomUUID().slice(0, 8);
  await m.saveCampaign({
    ...emptyDraft(), brand: { name: "A19E " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: [], colors: [], tiers: [], sizeExtra: {}, skus: {} } },
    slug, internalName: "A19E", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", status: "published", comments: [], experience: defaultExperience(),
  });
  const c = (await m.getPublishedCampaign(slug))!;
  const mk = async (telefono: string, correo: string) => (await m.createOrder({
    requestId: randomUUID(), code: code(), campaignId: c.id, brandId: c.brandId, priceCop: 23000, producto: "Camiseta", nombres: "Titular",
    telefono, departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo, quantity: 1, items: [],
    discountCop: 0, extrasCop: 0, totalCop: 23000, consent,
  })).order;
  const p = phone(), mail = `a19e-${randomUUID().slice(0, 6)}@ejemplo.co`;
  await mk(p, mail); await mk(p, "otro@ejemplo.co"); await mk(phone(), mail);
  assert.equal((await m.suppressEmail(c.brandId, mail)).pedidos, 3);
});
