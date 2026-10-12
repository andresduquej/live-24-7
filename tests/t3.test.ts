// T3 (RESPUESTA-5 §4): una supresión pedida directamente a Live se cumple en Live y se reenvía a la tienda.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
const { emptyDraft } = await import(`../src/lib/campaignDraft.ts`);
const { defaultExperience } = await import(`../src/lib/experience.ts`);
const { createSupabaseStore } = await import(`../src/server/supabaseStore.ts`);
const { processSuppressions } = await import(`../src/server/storeSync.ts`);
const { postSuppression } = await import(`../src/server/tienda.ts`);
const { startSim } = await import(`../scripts/tienda-sim.ts`);

const url = process.env.TEST_REST_URL!;
const opts = { skip: !url && "TEST_REST_URL no definido" };
const sql = (q: string) =>
  execFileSync("docker", ["exec", "-i", process.env.TEST_PG_CONTAINER ?? "live247-pg", "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1"], { input: q }).toString().trim();
const HMAC = "hmac-de-prueba-" + "x".repeat(10);

test("T3: el reenvío va firmado «<X-Fecha>.<cuerpo>» con el HMAC de la marca (y su token), y se leen las respuestas", async () => {
  const calls: { u: string; init: RequestInit }[] = [];
  const fake = (status: number, body: unknown = {}) => (async (u: string, init: RequestInit) => {
    calls.push({ u, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  const cfg = { url: "http://api:3000", token: "tok", key: "ropademo" };
  const ok = await postSuppression(cfg, HMAC, { whatsapp: "3001234567" }, fake(202, { ok: true, solicitud: "SUP-1", estado: "pendiente", plazo: "2026-11-02" }));
  assert.deepEqual(ok, { kind: "ok", solicitud: "SUP-1", plazo: "2026-11-02" });
  const { u, init } = calls[0];
  const h = new Headers(init.headers);
  assert.equal(u, "http://api:3000/integracion/live/supresion");
  assert.equal(init.method, "POST");
  assert.equal(init.body, '{"whatsapp":"3001234567"}');
  assert.ok(Math.abs(Date.parse(h.get("x-fecha")!) - Date.now()) < 5_000);
  assert.equal(h.get("x-firma"), createHmac("sha256", HMAC).update(`${h.get("x-fecha")}.${init.body}`).digest("hex"));
  assert.equal(h.get("authorization"), "Bearer tok");
  const kind = async (status: number, body: unknown = {}) => (await postSuppression(cfg, HMAC, { pedidoLive: "LV-0A1B2C3D" }, fake(status, body))).kind;
  assert.equal(await kind(409, { error: "firma_repetida" }), "repetida");
  assert.equal(await kind(401, { error: "firma_invalida" }), "auth");
  assert.equal(await kind(422, { error: "datos" }), "definitivo");
  assert.equal(await kind(413, { error: "demasiado_grande" }), "definitivo");
  assert.equal(await kind(429), "temporal");
  assert.equal(await kind(503, { error: "temporal" }), "temporal");
  const broken = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
  assert.equal((await postSuppression(cfg, HMAC, { pedidoLive: "LV-0A1B2C3D" }, broken)).kind, "temporal");
});

async function setup(integrated = true) {
  const s = createSupabaseStore({ restUrl: url, key: "local" });
  const sim = await startSim({ port: 0, hmac: HMAC });
  const id = await s.saveCampaign({
    ...emptyDraft(), brand: { name: "T3 " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: [], colors: [], tiers: [], sizeExtra: {}, skus: {} } },
    slug: "t3-" + randomUUID().slice(0, 8), internalName: "T3", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    status: "published", comments: [], experience: defaultExperience(),
  });
  const d = (await s.getCampaignDraft(id))!;
  const key = "t" + randomUUID().replace(/-/g, "").slice(0, 10);
  if (integrated) sql(`update brands set store_key = '${key}' where id = '${d.brand.id}';`);
  const env = { TIENDA_URL: sim.url, [`TIENDA_TOKEN_${key.toUpperCase()}`]: "tok-sim", [`TIENDA_HMAC_${key.toUpperCase()}`]: HMAC };
  const c = (await s.getPublishedCampaign(d.slug))!;
  const phone = "31" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
  const { order } = await s.createOrder({
    requestId: randomUUID(), code: "LV-" + randomUUID().slice(0, 8).toUpperCase(), campaignId: c.id, brandId: c.brandId,
    priceCop: 23000, producto: "Camiseta", nombres: "Titular Real", telefono: phone, departamento: "Antioquia",
    municipio: "Medellín", direccion: "Calle Real 1-2", complemento: "", correo: "", quantity: 1, items: [],
    discountCop: 0, extrasCop: 0, totalCop: 23000, consent: { text: "Autorizo el tratamiento de mis datos personales.", version: "0123456789ab", at: new Date().toISOString() },
  });
  // Solo esta solicitud cuenta en el ciclo (la base de pruebas acumula las de otras corridas, L-15).
  const only = (sid: string) => sql(`update store_suppressions set next_at = now() + interval '1 day' where id <> '${sid}' and state = 'pendiente'; update store_suppressions set next_at = now() where id = '${sid}';`);
  const run = (e: Record<string, string | undefined> = env) => processSuppressions(s, { env: e, log: () => {} });
  const row = (sid: string) => sql(`select state || '|' || coalesce(whatsapp, '-') || '|' || coalesce(pedido_live, '-') || '|' || attempts || '|' || coalesce(last_error, '-') from store_suppressions where id = '${sid}'`);
  return { s, sim, env, c, order, phone, key, only, run, row, brandId: c.brandId };
}

test("T3: marca integrada → Live suprime lo suyo, encola el reenvío y la tienda lo recibe (202); el dato se borra al enviarlo", opts, async () => {
  const t = await setup();
  try {
    const r = await t.s.suppressDirect(t.brandId, null, t.phone);
    assert.equal(r.reenvio, true);
    assert.ok(r.registros >= 1);
    assert.equal(sql(`select telefono from orders where id = '${t.order.id}'`), "3000000000");
    assert.equal(t.row(r.id), `pendiente|${t.phone}|-|0|-`);
    t.only(r.id);
    assert.equal(await t.run(), 1);
    assert.deepEqual(t.sim.suppressions.map((x) => x.body), [{ whatsapp: t.phone }]);
    assert.equal(t.row(r.id), "enviado|-|-|1|-");
    const listed = (await t.s.listSuppressions(200)).find((x) => x.id === r.id)!;
    assert.equal(listed.state, "enviado");
    assert.match(listed.storeRequest ?? "", /^SUP-/);
    assert.match(listed.storeDeadline ?? "", /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(listed.subject, null);
  } finally {
    await t.sim.close();
  }
});

test("T3: tienda caída → pendiente con espera; firma rechazada → pendiente para revisar; 422 → fallido; «Reintentar» lo devuelve", opts, async () => {
  const t = await setup();
  try {
    const r = await t.s.suppressDirect(t.brandId, t.order.code, null);
    assert.equal(t.row(r.id), `pendiente|-|${t.order.code}|0|-`);
    await fetch(`${t.sim.url}/_sim/modo`, { method: "POST", body: JSON.stringify({ caida: true }) });
    t.only(r.id);
    await t.run();
    assert.match(t.row(r.id), new RegExp(`^pendiente\\|-\\|${t.order.code}\\|1\\|HTTP 503`));
    assert.equal(sql(`select next_at > now() + interval '30 seconds' from store_suppressions where id = '${r.id}'`), "t");
    await fetch(`${t.sim.url}/_sim/modo`, { method: "POST", body: JSON.stringify({ caida: false }) });
    t.only(r.id);
    await t.run({ ...t.env, [`TIENDA_HMAC_${t.key.toUpperCase()}`]: "otro-secreto-de-la-marca" });
    assert.match(t.row(r.id), /^pendiente\|-\|LV-[0-9A-F]{8}\|2\|.*firma/);
    await fetch(`${t.sim.url}/_sim/modo`, { method: "POST", body: JSON.stringify({ supresion: 422 }) });
    t.only(r.id);
    await t.run();
    assert.match(t.row(r.id), /^fallido\|-\|LV-[0-9A-F]{8}\|3\|422/);
    assert.equal(await t.s.retrySuppression(r.id), true);
    assert.match(t.row(r.id), /^pendiente\|-\|LV-[0-9A-F]{8}\|/);
    assert.equal(await t.s.retrySuppression(r.id), false); // solo los fallidos
    await fetch(`${t.sim.url}/_sim/modo`, { method: "POST", body: JSON.stringify({ supresion: 0 }) });
    t.only(r.id);
    await t.run();
    assert.match(t.row(r.id), /^enviado\|-\|-\|/);
    assert.deepEqual(t.sim.suppressions.map((x) => x.body), [{ pedidoLive: t.order.code }]);
  } finally {
    await t.sim.close();
  }
});

test("T3: marca sin integración → solo se suprime en Live (sin reenvío y sin guardar el dato)", opts, async () => {
  const t = await setup(false);
  try {
    const r = await t.s.suppressDirect(t.brandId, null, t.phone);
    assert.equal(r.reenvio, false);
    assert.ok(r.registros >= 1);
    assert.equal(t.row(r.id), "local|-|-|0|-");
  } finally {
    await t.sim.close();
  }
});

test("T3: la misma solicitud dos veces no duplica el reenvío pendiente; datos inválidos se rechazan", opts, async () => {
  const t = await setup();
  try {
    const a = await t.s.suppressDirect(t.brandId, null, t.phone);
    const b = await t.s.suppressDirect(t.brandId, null, "+57 " + t.phone);
    assert.equal(b.id, a.id);
    assert.equal(sql(`select count(*) from store_suppressions where brand_id = '${t.brandId}' and state = 'pendiente'`), "1");
    await assert.rejects(t.s.suppressDirect(t.brandId, "LV-123", null));
    await assert.rejects(t.s.suppressDirect(t.brandId, null, "12345"));
    await assert.rejects(t.s.suppressDirect(t.brandId, t.order.code, t.phone)); // un solo titular por solicitud
  } finally {
    await t.sim.close();
  }
});

test("P-29: por correo → borra contactos y chat con ese correo y anonimiza sus pedidos; en marca integrada reenvía cada pedido; no guarda el correo", opts, async () => {
  const t = await setup();
  try {
    const email = `t3-${randomUUID().slice(0, 8)}@ejemplo.co`;
    const { order: o2 } = await t.s.createOrder({
      requestId: randomUUID(), code: "LV-" + randomUUID().slice(0, 8).toUpperCase(), campaignId: t.c.id, brandId: t.brandId,
      priceCop: 23000, producto: "Camiseta", nombres: "Con Correo", telefono: "3" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0"), departamento: "Antioquia",
      municipio: "Medellín", direccion: "Calle 2", complemento: "", correo: email.toUpperCase(), quantity: 1, items: [],
      discountCop: 0, extrasCop: 0, totalCop: 23000, consent: { text: "Autorizo el tratamiento de mis datos personales.", version: "0123456789ab", at: new Date().toISOString() },
    });
    await t.s.createLead({ requestId: randomUUID(), brandId: t.brandId, campaignId: t.c.id, email, whatsapp: null, consentText: "Autorizo a la tienda a avisarme de próximos lives." });
    await t.s.createChatMessage({ campaignId: t.c.id, brandId: t.brandId, sessionHash: null, viewerName: "Usuario 1", body: `mi correo es ${email}`, phone: null, email, intent: "contacto", atSecond: 10 });
    const r = await t.s.suppressEmail(t.brandId, ` ${email} `);
    assert.ok(r.registros >= 3, String(r.registros));
    assert.equal(r.pedidos, 1);
    assert.equal(sql(`select count(*) from leads where brand_id = '${t.brandId}' and lower(email) = '${email}'`), "0");
    assert.equal(sql(`select count(*) from chat_messages where brand_id = '${t.brandId}' and lower(email) = '${email}'`), "0");
    assert.equal(sql(`select nombres || '|' || coalesce(correo, '-') from orders where id = '${o2.id}'`), "[suprimido]|-");
    assert.equal(t.row(r.id), "local|-|-|0|-"); // el registro del correo no guarda el dato
    assert.equal(sql(`select count(*) from store_suppressions where brand_id = '${t.brandId}' and kind = 'pedido' and pedido_live = '${o2.code}' and state = 'pendiente'`), "1");
    await assert.rejects(t.s.suppressEmail(t.brandId, "no-es-correo"));
  } finally {
    await t.sim.close();
  }
});

test("P-29 (memoria): por correo borra los contactos y los mensajes del chat con ese correo, solo en esa marca", async () => {
  const { createMemoryStore } = await import(`../src/server/memoryStore.ts`);
  const s = createMemoryStore();
  const b1 = randomUUID(), b2 = randomUUID(), c = randomUUID(), email = `p29-${randomUUID().slice(0, 6)}@ejemplo.co`;
  const consentText = "Autorizo a la tienda a avisarme de próximos lives.";
  await s.createLead({ requestId: randomUUID(), brandId: b1, campaignId: c, email, whatsapp: null, consentText });
  await s.createLead({ requestId: randomUUID(), brandId: b2, campaignId: c, email, whatsapp: null, consentText });
  await s.createChatMessage({ campaignId: c, brandId: b1, sessionHash: null, viewerName: "Usuario 1", body: "hola", phone: null, email: email.toUpperCase(), intent: "contacto", atSecond: 10 });
  const r = await s.suppressEmail(b1, ` ${email.toUpperCase()} `);
  assert.deepEqual([r.registros, r.pedidos], [2, 0]); // contacto + mensaje del chat
  assert.equal((await s.suppressEmail(b1, email)).registros, 0); // ya no queda nada en esa marca
  assert.equal((await s.suppressEmail(b2, email)).registros, 1); // la otra marca no se tocó
  await assert.rejects(s.suppressEmail(b1, "no-es-correo"));
});
