// Prueba contra PostgREST real (local en Docker). Se omite si no hay URL de prueba.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { CodeConflictError, createSupabaseStore } from "../src/server/supabaseStore.ts";

const url = process.env.TEST_REST_URL;
const opts = { skip: !url && "TEST_REST_URL no definido" };
const CONSENT = { text: "Autorizo el tratamiento de mis datos (prueba)", version: "0123456789ab", at: new Date().toISOString() };

test("campaña publicada con producto, marca y comentarios ordenados", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = await s.getPublishedCampaign("demo-bebes");
  assert.ok(c);
  assert.equal(c.product.priceCop, 99900);
  assert.equal(c.comments.length, 5);
  assert.deepEqual(c.comments.map((x) => x.t), [2, 6, 12, 20, 30]);
  assert.equal(await s.getPublishedCampaign("no-existe"), null);
});

test("pedido idempotente, listado paginado y cambio de estado", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const requestId = randomUUID();
  const order = {
    requestId, code: "LV-" + requestId.slice(0, 8).toUpperCase(), campaignId: c.id, brandId: c.brandId,
    priceCop: 99900, producto: c.product.name, nombres: "Ana Pérez", telefono: "3001234567",
    departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 10 # 20-30", complemento: "", correo: "", consent: CONSENT,
  };
  const a = await s.createOrder(order);
  const b = await s.createOrder(order);
  assert.equal(a.created, true);
  assert.equal(b.created, false);
  assert.equal(a.order.id, b.order.id);
  const page = await s.listOrders(1, 2);
  assert.ok(page.total >= 1);
  assert.ok(page.items.length <= 2);
  assert.equal(await s.setOrderStatus(a.order.id, "confirmado"), true);
  assert.equal(await s.setOrderStatus(randomUUID(), "confirmado"), false);
  const empty = await s.listOrders(9999, 50);
  assert.equal(empty.items.length, 0);
});

test("límite persistente: 3 permitidos y el 4.º no", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const ip = "test-" + randomUUID();
  const r = [];
  for (let i = 0; i < 4; i++) r.push(await s.allowSubmit(ip, 3, 60_000));
  assert.deepEqual(r, [true, true, true, false]);
});

test("límite atómico: 20 peticiones simultáneas con máximo 5 → exactamente 5 (H-03)", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const ip = "race-" + randomUUID();
  const r = await Promise.all(Array.from({ length: 20 }, () => s.allowSubmit(ip, 5, 60_000)));
  assert.equal(r.filter(Boolean).length, 5);
});

test("código repetido → CodeConflictError (H-17)", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const base = {
    campaignId: c.id, brandId: c.brandId, priceCop: 99900, producto: c.product.name, nombres: "Ana Pérez",
    telefono: "3001234567", departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "", consent: CONSENT,
  };
  const code = "LV-" + randomUUID().slice(0, 8).toUpperCase();
  await s.createOrder({ ...base, requestId: randomUUID(), code });
  await assert.rejects(s.createOrder({ ...base, requestId: randomUUID(), code }), CodeConflictError);
});

test("evento válido se guarda; tipo inválido lo rechaza la base", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  await s.recordEvent({ campaignId: c.id, sessionId: randomUUID(), type: "play", atSecond: 3 });
  await assert.rejects(s.recordEvent({ campaignId: c.id, sessionId: randomUUID(), type: "hack" as never, atSecond: 0 }));
});

const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${url}/${path}`, { ...init, headers: { "content-type": "application/json", prefer: "return=representation", ...(init.headers as object) } });

test("producto inactivo → la campaña no se ofrece (H-06)", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  await rest("products?name=eq.Kit%20de%20bienvenida%20para%20beb%C3%A9", { method: "PATCH", body: JSON.stringify({ active: false }) });
  try {
    assert.equal(await s.getPublishedCampaign("demo-bebes"), null);
  } finally {
    await rest("products?name=eq.Kit%20de%20bienvenida%20para%20beb%C3%A9", { method: "PATCH", body: JSON.stringify({ active: true }) });
  }
  assert.ok(await s.getPublishedCampaign("demo-bebes"));
});

test("cambio de estado queda en el historial y actualiza updated_at (H-09/H-21)", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const { order } = await s.createOrder({
    requestId: randomUUID(), code: "LV-" + randomUUID().slice(0, 8).toUpperCase(), campaignId: c.id, brandId: c.brandId,
    priceCop: 99900, producto: c.product.name, nombres: "Ana Pérez", telefono: "3001234567", departamento: "Antioquia",
    municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "", consent: CONSENT,
  });
  assert.equal(await s.setOrderStatus(order.id, "despachado"), true);
  const hist = (await (await rest(`order_status_changes?order_id=eq.${order.id}&select=from_status,to_status`)).json()) as unknown[];
  assert.deepEqual(hist, [{ from_status: "capturado", to_status: "despachado" }]);
});

test("purga de datos responde con conteos (H-05)", opts, async () => {
  const r = await rest("rpc/purge_old_data", { method: "POST", body: "{}" });
  assert.equal(r.status, 200);
  const j = (await r.json()) as Record<string, number>;
  assert.deepEqual(Object.keys(j).sort(), ["chat", "eventos", "intentos", "intentos_login", "pedidos_anonimizados", "sesiones_revocadas"]);
});

test("purge_old_data anonimiza también pedidos abiertos viejos (A-003 A3-04) y allow_submit valida parámetros (A3-09)", opts, async () => {
  const { execFileSync } = await import("node:child_process");
  const sql = (q: string) =>
    execFileSync("docker", ["exec", "-i", (process.env.TEST_PG_CONTAINER ?? "live247-pg"), "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1"], { input: q }).toString().trim();
  const out = sql(`
    begin;
    insert into orders (code, campaign_id, brand_id, product_name, price_cop, nombres, telefono, departamento, municipio, direccion, request_id, created_at, consent_text, consent_version, consent_at)
    select 'LV-00A3A3A3', c.id, c.brand_id, 'x', 1000, 'Ana Real', '3001234567', 'Valle del Cauca', 'Cali', 'Calle 1', gen_random_uuid(), now() - interval '800 days', 'Autorizo el tratamiento de mis datos', '0123456789ab', now()
      from campaigns c limit 1;
    select purge_old_data() is not null;
    select nombres || '|' || status from orders where code = 'LV-00A3A3A3';
    rollback;`);
  assert.match(out, /anonimizado\|cancelado/);
  assert.throws(() => sql("select allow_submit('x', 1, -100);"));
});

test("P-23: límite de login atómico y compartido en la base", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const key = "ip:test-" + Date.now();
  // 15 reservas en paralelo con tope 10 → exactamente 10 pasan
  const r = await Promise.all(Array.from({ length: 15 }, () => s.reserveLoginAttempt(key, 10, 60_000)));
  assert.equal(r.filter((x) => x !== null).length, 10);
  // liberar una (contraseña correcta) deja hueco para otra
  await s.releaseLoginAttempt(r.find((x) => x !== null)!);
  assert.notEqual(await s.reserveLoginAttempt(key, 10, 60_000), null);
  assert.equal(await s.reserveLoginAttempt(key, 10, 60_000), null);
  // otra instancia (otro cliente) ve el mismo tope
  const s2 = createSupabaseStore({ restUrl: url!, key: "local" });
  assert.equal(await s2.reserveLoginAttempt(key, 10, 60_000), null);
});

test("P-23: revocación de sesión visible para todas las instancias", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const s2 = createSupabaseStore({ restUrl: url!, key: "local" });
  const h = (Date.now().toString(16) + "a".repeat(64)).slice(0, 64);
  assert.equal(await s2.isSessionHashRevoked(h), false);
  await s.revokeSessionHash(h, new Date(Date.now() + 3600_000));
  assert.equal(await s2.isSessionHashRevoked(h), true);
  await s.revokeSessionHash(h, new Date(Date.now() + 3600_000)); // idempotente
  await assert.rejects(s.revokeSessionHash("no-es-hash", new Date(Date.now() + 1000)));
});

test("A-007: purga limpia intentos de login viejos y sesiones vencidas; una sola fuente de video", opts, async () => {
  const { execFileSync } = await import("node:child_process");
  const sql = (q: string) =>
    execFileSync("docker", ["exec", "-i", process.env.TEST_PG_CONTAINER ?? "live247-pg", "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1"], { input: q }).toString().trim();
  sql(`insert into admin_login_attempts (key, created_at) select 'ip:viejo'||g, now()-interval '30 days' from generate_series(1,50) g;
       insert into admin_revoked_sessions values (repeat('e',64), now()-interval '1 hour');`);
  const r = JSON.parse(sql("select purge_old_data()"));
  assert.ok(r.intentos_login >= 50 && r.sesiones_revocadas >= 1);
  assert.equal(sql("select count(*) from admin_login_attempts where key like 'ip:viejo%'"), "0");
  assert.throws(() => sql("begin; update campaigns set youtube_id='M7lc1UVf-VE' where mux_playback_id is not null or video_src is not null; rollback;"));
});

test("A-007: sin respuesta de la base se falla rápido (tiempo límite)", async () => {
  const hang = (() => new Promise(() => {})) as unknown as typeof fetch;
  const s = createSupabaseStore({ restUrl: "http://x", key: "k", timeoutMs: 300,
    fetch: ((u: string, i: RequestInit) => new Promise((_, rej) => i.signal?.addEventListener("abort", () => rej(new Error("timeout"))))) as unknown as typeof fetch });
  void hang;
  const t = Date.now();
  await assert.rejects(s.isSessionHashRevoked("a".repeat(64)));
  assert.ok(Date.now() - t < 2000);
});

test("D-33/D-35: experiencia y comentarios de espectador se guardan; contactos idempotentes", opts, async () => {
  const { emptyDraft } = await import("../src/lib/campaignDraft.ts");
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const d = emptyDraft();
  Object.assign(d, { slug: "exp-" + Date.now(), internalName: "Exp", status: "published", youtubeId: "M7lc1UVf-VE" });
  d.brand = { name: "Marca Exp", whatsapp: "573001112233" };
  d.product = { name: "Producto Exp", description: "", priceCop: 1000, active: true, options: { sizes: [], colors: [], tiers: [] } };
  d.comments = [{ t: 1, name: "Ana", text: "hola" }, { t: 2, name: "Usuario #", text: "¿XL?", viewer: true }];
  d.experience.end.storeUrl = "https://tienda.example.co/";
  d.experience.joins.everySec = 20;
  const id = await s.saveCampaign(d);
  const back = await s.getCampaignDraft(id);
  assert.equal(back?.experience.end.storeUrl, "https://tienda.example.co/");
  assert.equal(back?.experience.joins.everySec, 20);
  assert.deepEqual(back?.comments.map((c) => Boolean(c.viewer)), [false, true]);
  const pub = await s.getPublishedCampaign(d.slug);
  assert.equal(pub?.comments[1].viewer, true);
  const lead = { requestId: randomUUID(), brandId: pub!.brandId, campaignId: pub!.id, email: null, whatsapp: "573001234567", consentText: "Autorizo el uso de mis datos" };
  assert.equal((await s.createLead(lead)).created, true);
  assert.equal((await s.createLead(lead)).created, false);
  const list = await s.listLeads(1, 10);
  assert.ok(list.items.some((l) => l.whatsapp === "573001234567" && l.brand === "Marca Exp"));
  await assert.rejects(s.createLead({ ...lead, requestId: randomUUID(), whatsapp: null }));
});

test("A-008: un contacto por marca y sin caracteres de dirección en la autorización", opts, async () => {
  const { emptyDraft } = await import("../src/lib/campaignDraft.ts");
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const d = emptyDraft();
  Object.assign(d, { slug: "dup-" + Date.now(), internalName: "Dup", status: "published", youtubeId: "M7lc1UVf-VE" });
  d.brand = { name: "Marca Dup", whatsapp: "" };
  d.showWhatsapp = false;
  d.product = { name: "Producto Dup", description: "", priceCop: 1000, active: true, options: { sizes: [], colors: [], tiers: [] } };
  await s.saveCampaign(d);
  const pub = (await s.getPublishedCampaign(d.slug))!;
  const base = { brandId: pub.brandId, campaignId: pub.id, email: "Ana@X.co", whatsapp: null, consentText: "Autorizo el uso de mis datos" };
  assert.equal((await s.createLead({ ...base, requestId: randomUUID() })).created, true);
  assert.equal((await s.createLead({ ...base, requestId: randomUUID(), email: "ana@x.co" })).created, false);
  await assert.rejects(s.createLead({ ...base, requestId: randomUUID(), email: "otra@x.co", consentText: "Autorizo \u202E el uso" }));
});

test("pack: pedido con paquete y variantes; la base rechaza totales incoherentes", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const base = {
    code: "LV-" + randomUUID().slice(0, 8).toUpperCase(), campaignId: c.id, brandId: c.brandId, producto: "Camiseta", priceCop: 23000,
    nombres: "Ana Pérez", telefono: "3001234567", departamento: "Antioquia", municipio: "Medellín", direccion: "Cra 1 # 2-3", complemento: "", correo: "", consent: CONSENT,
  };
  const items = [{ size: "SM", color: "Negro" }, { size: "LXL", color: "Blanco" }, { size: "SM", color: "Blanco" }];
  const { order } = await s.createOrder({ ...base, requestId: randomUUID(), quantity: 3, items, discountCop: 9000, totalCop: 60000 });
  assert.equal(order.totalCop, 60000);
  assert.deepEqual(order.items, items);
  await assert.rejects(s.createOrder({ ...base, code: base.code + "X", requestId: randomUUID(), quantity: 3, items, discountCop: 0, totalCop: 1000 }));
  await assert.rejects(s.createOrder({ ...base, code: base.code + "Y", requestId: randomUUID(), quantity: 3, items: items.slice(0, 2), discountCop: 9000, totalCop: 60000 }));
});

test("A-009: la base rechaza variantes basura y descuentos fuera de paquete", opts, async () => {
  const { execFileSync } = await import("node:child_process");
  const sql = (q: string) => execFileSync("docker", ["exec", "-i", process.env.TEST_PG_CONTAINER ?? "live247-pg", "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1"], { input: q, stdio: "pipe" }).toString().trim();
  const ins = (cols: string) => `begin; insert into orders (request_id, code, campaign_id, brand_id, product_name, price_cop, nombres, telefono, departamento, municipio, direccion, consent_text, consent_version, consent_at, ${cols.split("|")[0]})
    select gen_random_uuid(), 'LV-' || upper(substr(md5(random()::text), 1, 8)), c.id, c.brand_id, 'x', 23000, 'Ana Pérez', '3001234567', 'Antioquia', 'Medellín', 'Cra 1 # 2-3', 'Autorizo el tratamiento de mis datos', '0123456789ab', now(), ${cols.split("|")[1]} from campaigns c limit 1; rollback;`;
  assert.throws(() => sql(ins(`quantity, items|3, '[1, "=HYPERLINK(1)", {}]'`)));
  assert.throws(() => sql(ins(`quantity, items, discount_cop|3, '[]', 69000`)));       // total 0: nunca gratis
  assert.throws(() => sql(ins(`quantity, discount_cop|1, 1000`)));                     // descuento sin paquete
  assert.throws(() => sql(ins(`quantity, items|1, '[{"size":"SM","color":"Negro","x":1}]'`)));
  sql(ins(`quantity, items, discount_cop|3, '[{"size":"SM","color":"Negro"},{"size":"","color":"Blanco"},{"size":"LXL","color":""}]', 9000`));
});

test("C-1: la base exige la autorización de datos en pedidos nuevos", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const base = {
    campaignId: c.id, brandId: c.brandId, priceCop: 99900, producto: c.product.name, nombres: "Ana Pérez", telefono: "3001234567",
    departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "",
  };
  await assert.rejects(s.createOrder({ ...base, requestId: randomUUID(), code: "LV-" + randomUUID().slice(0, 8).toUpperCase() }));
  const { order } = await s.createOrder({ ...base, requestId: randomUUID(), code: "LV-" + randomUUID().slice(0, 8).toUpperCase(), consent: CONSENT });
  assert.ok(order.id);
});

test("U-1: upsell se suma al mismo pedido una sola vez y la conversión se reclama una sola vez", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const { order } = await s.createOrder({
    campaignId: c.id, brandId: c.brandId, priceCop: 99900, producto: c.product.name, nombres: "Ana Pérez", telefono: "3001234567",
    departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "", consent: CONSENT,
    requestId: randomUUID(), code: "LV-" + randomUUID().slice(0, 8).toUpperCase(),
  });
  assert.equal(await s.addUpsell(order.id, "Collar", 12900, 600), 99900 + 12900);
  assert.equal(await s.addUpsell(order.id, "Collar", 12900, 600), null);
  assert.equal(await s.claimConversion(order.id), 112800);
  assert.equal(await s.claimConversion(order.id), null);
  assert.equal((await s.getOrder(order.id))!.upsellName, "Collar");
});
