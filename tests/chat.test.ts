// Chat del live → panel y seguimiento automático (D-52).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { analyzeChat, findPhone, maskPhone } from "../src/lib/chatIntent.ts";
import { normalizeExperience } from "../src/lib/experience.ts";
import { createSupabaseStore } from "../src/server/supabaseStore.ts";
import { processFollowups } from "../src/server/followupSync.ts";
import { chatToken, consentHash, newRefCode, verifyChatToken } from "../src/server/chatToken.ts";

const url = process.env.TEST_REST_URL;
const opts = { skip: !url && "TEST_REST_URL no definido" };

test("detección: celulares colombianos en cualquier formato, sin falsos positivos", () => {
  assert.equal(findPhone("mi número 300 123 4567"), "573001234567");
  assert.equal(findPhone("escríbeme al +57 315-987-6543 porfa"), "573159876543");
  assert.equal(findPhone("3209998877"), "573209998877");
  assert.equal(findPhone("la de 23000 pesos"), null);
  assert.equal(findPhone("cédula 1032456789"), null);
  assert.equal(findPhone("pedido 12300123456789"), null);
  assert.equal(maskPhone("573001234567"), "300 •••• 567");
});

test("intención: compra, precio, talla, envío, pago y contacto", () => {
  assert.equal(analyzeChat("la quiero en negro 3001234567").intent, "compra");
  assert.equal(analyzeChat("¿cuánto vale?").intent, "precio");
  assert.equal(analyzeChat("hay talla XXL?").intent, "talla");
  assert.equal(analyzeChat("hacen envíos a Pasto?").intent, "envio");
  assert.equal(analyzeChat("se puede pagar contra entrega").intent, "pago");
  assert.equal(analyzeChat("3001234567").intent, "contacto");
  assert.equal(analyzeChat("qué lindo todo").intent, "otro");
  assert.equal(analyzeChat("mi correo es Ana@Mail.com").email, "ana@mail.com");
});

test("permiso de autorización: firmado, por mensaje y con vencimiento", () => {
  const id = randomUUID();
  const t = chatToken(id, "Texto de autorización mostrado", 1_000_000);
  assert.deepEqual(verifyChatToken(t, 1_000_500), { id, consent: consentHash("Texto de autorización mostrado") });
  assert.equal(verifyChatToken(t, 1_000_000 + 31 * 60_000), null);
  assert.equal(verifyChatToken(t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"), 1_000_500), null);
  assert.match(newRefCode(), /^[a-z0-9]{10}$/);
});

test("configuración del seguimiento: valores por defecto y flujos por intención", () => {
  const f = normalizeExperience({ followUp: { delayMinutes: 9999, flowId: "123", flows: { compra: 77, precio: -1, raro: 5 } } }).followUp;
  assert.equal(f.enabled, true);
  assert.ok(f.consent.includes("es mío"));
  assert.equal(f.delayMinutes, 20);
  assert.equal(f.flowId, 123);
  assert.deepEqual(f.flows, { compra: 77 });
  assert.ok(f.consent.includes("WhatsApp"));
});

async function botcakeSim() {
  const calls: { path: string; token: string; body: Record<string, unknown> }[] = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      calls.push({ path: req.url ?? "", token: String(req.headers["access-token"] ?? ""), body: JSON.parse(raw || "{}") });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: true }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", () => ok()));
  const port = (server.address() as { port: number }).port;
  return { base: `http://127.0.0.1:${port}`, calls, close: () => new Promise<void>((r) => server.close(() => r())) };
}

test("de punta a punta: mensaje con número → autoriza → Botcake recibe el enlace personal; si compró, no se le escribe", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const key = "c" + randomUUID().replace(/-/g, "").slice(0, 10);
  await fetch(`${url}/brands?id=eq.${c.brandId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ store_key: key }) });
  const exp = { ...c.experience, followUp: { ...c.experience.followUp, flowId: 4242, flows: { compra: 5151 } } };
  await fetch(`${url}/campaigns?id=eq.${c.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ experience: exp }) });
  const bot = await botcakeSim();
  try {
    const tel = "3" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
    const a = analyzeChat(`la quiero! mi cel ${tel}`);
    const id = await s.createChatMessage({ campaignId: c.id, brandId: c.brandId, sessionHash: null, viewerName: "Usuario 321", body: `la quiero! mi cel ${tel}`, ...a, atSecond: 42 });
    // Sin autorización: queda en el panel, sin seguimiento
    let page = await s.listChat(1, 50, "telefono");
    assert.equal(page.items.find((m) => m.id === id)!.lead, null);
    const ref = (await s.chatLeadUpsert(id, "Autorizo a la marca a escribirme por WhatsApp (prueba)", newRefCode(), a.intent, new Date(Date.now() - 1000)))!;
    assert.ok(ref);
    // A11-01/02: el mismo número no se vuelve a autorizar (ni a programar) en 7 días
    const idB = await s.createChatMessage({ campaignId: c.id, brandId: c.brandId, sessionHash: null, viewerName: "Otro", body: tel, ...analyzeChat(tel), atSecond: 3 });
    assert.equal(await s.chatLeadUpsert(idB, "Autorizo a la marca a escribirme por WhatsApp (prueba)", newRefCode(), "contacto", new Date()), null);
    const env = { [`BOTCAKE_PAGE_${key.toUpperCase()}`]: "waba_123", [`BOTCAKE_TOKEN_${key.toUpperCase()}`]: "tok-bot" };
    await processFollowups(s, { env, origin: "https://live.example", base: bot.base });
    const call = bot.calls.find((x) => (x.body.psid as string) === `wa_57${tel}`)!;
    assert.ok(call, "Botcake no recibió el envío");
    assert.equal(call.path, "/pages/waba_123/flows/send_flow");
    assert.equal(call.token, "tok-bot");
    assert.equal(call.body.flow_id, 5151); // flujo de «compra»
    assert.equal((call.body.payload as Record<string, string>).link, `https://live.example/v/demo-bebes?r=${ref}`);
    page = await s.listChat(1, 50, "compra");
    const row = page.items.find((m) => m.id === id)!;
    assert.equal(row.lead?.followupState, "enviado");
    // Visita y compra por el enlace → conversión visible
    assert.equal(await s.markRefVisit(ref), true);
    await s.createOrder({
      requestId: randomUUID(), code: "LV-R" + randomUUID().slice(0, 6).toUpperCase(), campaignId: c.id, brandId: c.brandId, priceCop: 99900, producto: c.product.name,
      nombres: "Ana", telefono: tel, departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "",
      consent: { text: "Autorizo el tratamiento de mis datos (prueba)", version: "0123456789ab", at: new Date().toISOString() }, refCode: ref,
    });
    const row2 = (await s.listChat(1, 50, "compra")).items.find((m) => m.id === id)!;
    assert.equal(row2.lead?.orders, 1);
    assert.ok(row2.lead?.lastVisitAt);

    // Otra persona que ya compró antes de que toque escribirle → «compró», sin mensaje
    const tel2 = "3" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
    const id2 = await s.createChatMessage({ campaignId: c.id, brandId: c.brandId, sessionHash: null, viewerName: "Usuario 9", body: tel2, ...analyzeChat(tel2), atSecond: 1 });
    await s.chatLeadUpsert(id2, "Autorizo a la marca a escribirme por WhatsApp (prueba)", newRefCode(), "contacto", new Date(Date.now() - 1000));
    await s.createOrder({
      requestId: randomUUID(), code: "LV-S" + randomUUID().slice(0, 6).toUpperCase(), campaignId: c.id, brandId: c.brandId, priceCop: 99900, producto: c.product.name,
      nombres: "Beto", telefono: tel2, departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "",
      consent: { text: "Autorizo el tratamiento de mis datos (prueba)", version: "0123456789ab", at: new Date().toISOString() },
    });
    const before = bot.calls.length;
    await processFollowups(s, { env, origin: "https://live.example", base: bot.base });
    assert.equal(bot.calls.filter((x) => x.body.psid === `wa_57${tel2}`).length, 0);
    assert.equal((await s.listChat(1, 50, "contacto")).items.find((m) => m.id === id2)!.lead?.followupState, "compro");
    assert.ok(bot.calls.length >= before);

    // Sin Botcake configurado → «sin canal» (visible en el panel), no se pierde
    const tel3 = "3" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
    const id3 = await s.createChatMessage({ campaignId: c.id, brandId: c.brandId, sessionHash: null, viewerName: "Usuario 7", body: tel3, ...analyzeChat(tel3), atSecond: 1 });
    await s.chatLeadUpsert(id3, "Autorizo a la marca a escribirme por WhatsApp (prueba)", newRefCode(), "contacto", new Date(Date.now() - 1000));
    await processFollowups(s, { env: {}, origin: "https://live.example", base: bot.base });
    assert.equal((await s.listChat(1, 50, "contacto")).items.find((m) => m.id === id3)!.lead?.followupState, "sin_canal");
  } finally {
    await bot.close();
    await fetch(`${url}/brands?id=eq.${c.brandId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ store_key: null }) });
  }
});

test("A11-06: la autorización del seguimiento debe nombrar a la marca y a WhatsApp", async () => {
  const { normalizeExperience, validateExperience, defaultExperience } = await import("../src/lib/experience.ts");
  assert.ok(validateExperience({ followUp: { consent: "Acepto los términos de uso y ya." } }).followUp);
  assert.equal(normalizeExperience({ followUp: { consent: "Acepto los términos de uso y ya." } }).followUp.consent, defaultExperience().followUp.consent);
});

test("A11-02/05/04/03: tope de intentos, tiempo agotado sin reenvío, cierre solo del dueño, «Avísame» intacto y supresión del chat", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const key = "d" + randomUUID().replace(/-/g, "").slice(0, 10);
  await fetch(`${url}/brands?id=eq.${c.brandId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ store_key: key }) });
  const exp = { ...c.experience, followUp: { ...c.experience.followUp, flowId: 4242 } };
  await fetch(`${url}/campaigns?id=eq.${c.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ experience: exp }) });
  const env = { [`BOTCAKE_PAGE_${key.toUpperCase()}`]: "waba_1", [`BOTCAKE_TOKEN_${key.toUpperCase()}`]: "tok" };
  const telOf = () => "3" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
  const lead = async (tel: string) => {
    const id = await s.createChatMessage({ campaignId: c.id, brandId: c.brandId, sessionHash: null, viewerName: "U", body: tel, ...analyzeChat(tel), atSecond: 1 });
    await s.chatLeadUpsert(id, "Autorizo a la marca a escribirme por WhatsApp (prueba)", newRefCode(), "contacto", new Date(Date.now() - 1000));
    return id;
  };
  const { execFileSync } = await import("node:child_process");
  const sql = (q: string) =>
    execFileSync("docker", ["exec", "-i", process.env.TEST_PG_CONTAINER ?? "live247-pg", "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1"], { input: q }).toString().trim();
  // Solo este contacto vence (otros de corridas anteriores no compiten por la tanda de 10).
  sql(`update leads set followup_next_at = now() + interval '1 day' where followup_state = 'pendiente';`);
  const state = async (id: string) => (await s.listChat(1, 200, "contacto")).items.find((m) => m.id === id)?.lead?.followupState;
  try {
    // Botcake caído (503): 3 intentos como máximo, después «fallido»
    const tel = telOf();
    const id = await lead(tel);
    let calls = 0;
    const down = (async () => { calls++; return new Response("{}", { status: 503 }); }) as typeof fetch;
    for (let i = 0; i < 5; i++) {
      await processFollowups(s, { env, fetch: down, origin: "https://x.co" });
      sql(`update leads set followup_next_at = now() - interval '1 second' where whatsapp = '57${tel}';`); // el servidor ya no puede (A11-04)
    }
    assert.equal(await state(id), "fallido");
    assert.ok(calls <= 3, `llamadas: ${calls}`);
    // Tiempo agotado: «revisar», sin reenvío
    const tel2 = telOf();
    const id2 = await lead(tel2);
    const slow = (async () => { const e = new Error("t"); e.name = "TimeoutError"; throw e; }) as typeof fetch;
    await processFollowups(s, { env, fetch: slow, origin: "https://x.co" });
    assert.equal(await state(id2), "revisar");
    // Cierre solo del dueño del arriendo
    assert.equal(await s.finishFollowup(randomUUID(), randomUUID(), "enviado"), false);
    // «Avísame» intacto: el texto que aceptó ahí no se pisa al autorizar en el chat
    const tel3 = telOf();
    await s.createLead({ requestId: randomUUID(), brandId: c.brandId, campaignId: c.id, email: null, whatsapp: `57${tel3}`, consentText: "Texto de Avísame aceptado antes (prueba)" });
    await lead(tel3);
    const row = (await fetch(`${url}/leads?whatsapp=eq.57${tel3}&select=consent_text,chat_consent_text`).then((r) => r.json()))[0];
    assert.equal(row.consent_text, "Texto de Avísame aceptado antes (prueba)");
    assert.ok(row.chat_consent_text);
    // Supresión: borra el chat de esa persona
    await s.suppressSubject(c.brandId, null, tel2);
    assert.equal((await s.listChat(1, 500, "todos")).items.some((m) => m.id === id2), false);
  } finally {
    await fetch(`${url}/brands?id=eq.${c.brandId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ store_key: null }) });
  }
});
