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

test("A17-02: solo un 202 con la forma del contrato cuenta como recibida; cualquier otro 2xx no borra el dato", async () => {
  const cfg = { url: "http://api:3000", token: "tok", key: "ropademo" };
  const fake = (status: number, body: unknown) => (async () => new Response(status === 204 ? null : JSON.stringify(body), { status })) as unknown as typeof fetch;
  const kind = async (status: number, body: unknown = {}) => (await postSuppression(cfg, HMAC, { pedidoLive: "LV-0A1B2C3D" }, fake(status, body))).kind;
  const full = { ok: true, solicitud: "SUP-9", estado: "pendiente", plazo: "2026-11-02" };
  assert.equal(await kind(202, full), "ok");
  assert.equal(await kind(200, full), "temporal");
  assert.equal(await kind(204), "temporal");
  assert.equal(await kind(202, {}), "temporal");
  assert.equal(await kind(202, { ...full, ok: false }), "temporal");
  assert.equal(await kind(202, { ...full, estado: "ejecutada" }), "temporal");
  assert.equal(await kind(202, { ...full, solicitud: "" }), "temporal");
  assert.equal(await kind(202, { ...full, plazo: "pronto" }), "temporal");
});

test("A17-06: si las 72 h se cumplen durante el intento, un 409 repetido o un error interno la dejan «fallida» (no se reintenta sin fin)", async () => {
  // Desde A18-03, una solicitud que ya tiene 72 h ni se intenta; aquí el plazo se cumple DURANTE el intento.
  const T0 = Date.now();
  const old = new Date(T0 - 72 * 3_600_000 + 60_000).toISOString(); // 71 h 59 min al tomarla
  const job = { id: randomUUID(), brandId: randomUUID(), storeKey: "a17", pedidoLive: "LV-0A1B2C3D", whatsapp: null, attempts: 9, createdAt: old, retryFrom: null };
  const env = { TIENDA_URL: "http://api:3000", TIENDA_TOKEN_A17: "tok", TIENDA_HMAC_A17: HMAC };
  const run = async (f: typeof fetch, failFirstFinish = false) => {
    const fin: string[] = [];
    const store = {
      claimSuppressions: async () => [job],
      finishSuppression: async (_id: string, _o: string, r: { state: string }) => { fin.push(r.state); if (failFirstFinish && fin.length === 1) throw new Error("base caída"); return true; },
    };
    let calls = 0;
    const now = () => (calls++ === 0 ? T0 : T0 + 120_000); // la primera lectura (antes de enviar) es antes del plazo
    await processSuppressions(store as never, { env, fetch: f, now, log: () => {} });
    return fin;
  };
  const r409 = (async () => new Response(JSON.stringify({ error: "firma_repetida" }), { status: 409 })) as unknown as typeof fetch;
  assert.deepEqual(await run(r409), ["fallido"]);
  const r202 = (async () => new Response(JSON.stringify({ ok: true, solicitud: "SUP-1", estado: "pendiente", plazo: "2026-11-02" }), { status: 202 })) as unknown as typeof fetch;
  assert.deepEqual(await run(r202, true), ["enviado", "fallido"]);
});

test("A17-03 (memoria): suprimir un titular borra también sus mensajes del chat (por teléfono y por el correo de sus pedidos)", async () => {
  const { createMemoryStore } = await import(`../src/server/memoryStore.ts`);
  const s = createMemoryStore();
  const slug = "a17-" + randomUUID().slice(0, 8);
  await s.saveCampaign({
    ...emptyDraft(), brand: { name: "A17 " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: [], colors: [], tiers: [], sizeExtra: {}, skus: {} } },
    slug, internalName: "A17", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", status: "published", comments: [], experience: defaultExperience(),
  });
  const c = (await s.getPublishedCampaign(slug))!;
  const phone = "31" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0"), email = `a17-${randomUUID().slice(0, 6)}@ejemplo.co`;
  const { order } = await s.createOrder({
    requestId: randomUUID(), code: "LV-" + randomUUID().slice(0, 8).toUpperCase(), campaignId: c.id, brandId: c.brandId,
    priceCop: 23000, producto: "Camiseta", nombres: "Titular", telefono: phone, departamento: "Antioquia", municipio: "Medellín",
    direccion: "Calle 1", complemento: "", correo: email.toUpperCase(), quantity: 1, items: [], discountCop: 0, extrasCop: 0, totalCop: 23000,
    consent: { text: "Autorizo el tratamiento de mis datos personales.", version: "0123456789ab", at: new Date().toISOString() },
  });
  const msg = (p: string | null, e: string | null) => s.createChatMessage({ campaignId: c.id, brandId: c.brandId, sessionHash: null, viewerName: "Usuario 1", body: "hola", phone: p, email: e, intent: "contacto", atSecond: 1 });
  await msg(phone, null); await msg(null, email); await msg("3000000001", null);
  assert.equal(await s.suppressSubject(c.brandId, order.code, null), 3); // pedido + 2 mensajes del titular
  assert.equal(await s.suppressSubject(c.brandId, null, "3000000001"), 1); // el de otra persona seguía ahí
});

test("A17-01 (memoria): la supresión firmada exige un solo titular", async () => {
  const { createMemoryStore } = await import(`../src/server/memoryStore.ts`);
  const m = createMemoryStore();
  await assert.rejects(m.suppressSigned("f".repeat(64), 600, randomUUID(), "LV-0A1B2C3D", "3001112233"));
});

test("A17-01: la supresión firmada que llega de la tienda exige un solo titular; con dos no se toca nada", opts, async () => {
  const t = await setup();
  try {
    const sig = createHmac("sha256", "a17").update(randomUUID()).digest("hex");
    await assert.rejects(t.s.suppressSigned(sig, 600, t.brandId, t.order.code, "3001112233"));
    assert.equal(sql(`select nombres from orders where id = '${t.order.id}'`), "Titular Real");
  } finally {
    await t.sim.close();
  }
});

test("A17-04/05: no se guarda hash del titular; la misma persona no se duplica mientras su dato sigue guardado (la fallida se reabre)", opts, async () => {
  const t = await setup();
  try {
    assert.equal(sql(`select count(*) from information_schema.columns where table_name = 'store_suppressions' and column_name = 'subject_hash'`), "0");
    const a = await t.s.suppressDirect(t.brandId, null, t.phone);
    sql(`update store_suppressions set state = 'fallido', last_error = '422 datos' where id = '${a.id}'`);
    const b = await t.s.suppressDirect(t.brandId, null, t.phone);
    assert.equal(b.id, a.id);
    assert.equal(sql(`select state || '|' || coalesce(last_error, '-') || '|' || (retry_from is not null) from store_suppressions where id = '${a.id}'`), "pendiente|-|true");
    assert.equal(sql(`select count(*) from store_suppressions where brand_id = '${t.brandId}' and whatsapp = '${t.phone}'`), "1");
  } finally {
    await t.sim.close();
  }
});

test("A17-05 (memoria): la misma persona no se duplica mientras su dato sigue guardado (la fallida se reabre)", async () => {
  const { createMemoryStore } = await import(`../src/server/memoryStore.ts`);
  const m = createMemoryStore();
  const b = randomUUID();
  m.setBrandStoreKey(b, "a17m");
  const a = await m.suppressDirect(b, null, "3001112244");
  const job = (await m.claimSuppressions(10, 120, "w1")).find((j) => j.id === a.id)!;
  await m.finishSuppression(job.id, "w1", { state: "fallido", attempts: 1, error: "422 datos" });
  const again = await m.suppressDirect(b, null, "3001112244");
  assert.equal(again.id, a.id);
  const rows = (await m.listSuppressions(50)).filter((r) => r.brandId === b);
  assert.deepEqual(rows.map((r) => r.state), ["pendiente"]);
});

test("A18-03: a las 72 h justas ya no se envía a la tienda: queda «fallida» sin otro intento", async () => {
  const T0 = Date.parse("2026-10-15T12:00:00.000Z");
  const job = { id: randomUUID(), brandId: randomUUID(), storeKey: "a18", pedidoLive: "LV-0A1B2C3D", whatsapp: null, attempts: 7, createdAt: new Date(T0 - 72 * 3_600_000).toISOString(), retryFrom: null };
  const env = { TIENDA_URL: "http://api:3000", TIENDA_TOKEN_A18: "tok", TIENDA_HMAC_A18: HMAC };
  const fin: string[] = [];
  let posts = 0;
  const store = { claimSuppressions: async () => [job], finishSuppression: async (_i: string, _o: string, r: { state: string }) => (fin.push(r.state), true) };
  const f = (async () => (posts++, new Response(JSON.stringify({ ok: true, solicitud: "SUP-1", estado: "pendiente", plazo: "2026-11-02" }), { status: 202 }))) as unknown as typeof fetch;
  await processSuppressions(store as never, { env, fetch: f, now: () => T0, log: () => {} });
  assert.equal(posts, 0);
  assert.deepEqual(fin, ["fallido"]);
});

test("A18-05 (memoria): si la supresión firmada falla, la firma no queda gastada (como la transacción de la base)", async () => {
  const { createMemoryStore } = await import(`../src/server/memoryStore.ts`);
  const m = createMemoryStore();
  const sig = "e".repeat(64), b = randomUUID();
  const real = m.suppressSubject;
  m.suppressSubject = async () => { throw new Error("falla interna"); };
  await assert.rejects(m.suppressSigned(sig, 600, b, null, "3001112233"));
  m.suppressSubject = real;
  assert.notEqual(await m.suppressSigned(sig, 600, b, null, "3001112233"), null); // no responde «firma repetida»
});
