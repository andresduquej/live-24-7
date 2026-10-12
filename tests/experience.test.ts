import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultExperience, legalText, normalizeExperience, safeUrl, validateExperience, viewerName, fill } from "../src/lib/experience.ts";
import { dueComments, nextJoinDelay, numberFor, scheduledMsg } from "../src/lib/liveFeed.ts";
import { normalizeWhatsapp, validateLead } from "../src/lib/lead.ts";
import { formatComments, parseComments } from "../src/lib/campaignDraft.ts";

test("experiencia: normaliza basura, límites y URLs solo https", () => {
  const e = normalizeExperience({
    viewerName: "x".repeat(99), greeting: "Hola\u0000{usuario}", joins: { everySec: 1, enabled: "sí" },
    cta: { action: "hack", url: "javascript:alert(1)" },
    end: { storeUrl: "http://inseguro.co", visitUrl: "https://maps.app.goo.gl/abc", notify: { consent: "corto", ask: "fax" } },
  });
  assert.equal(e.viewerName.length, 30);
  assert.equal(e.greeting, "Hola {usuario}");
  assert.equal(e.joins.everySec, 3);
  assert.equal(e.joins.enabled, true); // no booleano → valor por defecto
  assert.equal(e.cta.action, "form");
  assert.equal(e.cta.url, "");
  assert.equal(e.end.storeUrl, "");
  assert.equal(e.end.visitUrl, "https://maps.app.goo.gl/abc");
  assert.equal(e.end.notify.consent, defaultExperience().end.notify.consent);
  assert.equal(e.end.notify.ask, "both");
  assert.deepEqual(normalizeExperience(null), defaultExperience());
  assert.equal(safeUrl("https://user:pw@x.co"), "");
});

test("experiencia: errores para el editor", () => {
  assert.ok(validateExperience({ end: { storeUrl: "tienda.com" } }).storeUrl);
  assert.ok(validateExperience({ cta: { action: "url", url: "" } }).ctaUrl);
  assert.deepEqual(validateExperience({ end: { storeUrl: "" } }), {});
});

test("nombres y plantillas", () => {
  assert.equal(viewerName("Usuario #", 347), "Usuario 347");
  assert.equal(viewerName("Clienta", 12), "Clienta 12");
  assert.equal(fill("¡Hola {usuario}! {usuario}", "U1"), "¡Hola U1! U1");
});

test("chat: comentarios de espectador con @ y número estable", () => {
  const { comments, errors } = parseComments("0:05 Ana: hola\n0:10 @Usuario #: ¿hay XL?\n0:12 @: vacío");
  assert.equal(errors.length, 1);
  assert.deepEqual(comments[1], { t: 10, name: "Usuario #", text: "¿hay XL?", viewer: true });
  assert.equal(formatComments(comments), "0:05 Ana: hola\n0:10 @Usuario #: ¿hay XL?");
  const a = scheduledMsg(comments[1], 1, 500), b = scheduledMsg(comments[1], 1, 500);
  assert.equal(a.name, b.name);
  assert.match(a.name, /^Usuario \d{3}$/);
  assert.equal(a.kind, "viewer");
  assert.equal(scheduledMsg(comments[0], 0, 500).kind, "brand");
  assert.deepEqual(dueComments(comments, 9), [0]);
  assert.ok(numberFor("x") >= 100 && numberFor("x") <= 999);
  assert.equal(nextJoinDelay(10, 0), 6000);
  assert.equal(nextJoinDelay(10, 1), 14000);
});

test("contacto: celular colombiano, correo y autorización obligatoria", () => {
  assert.equal(normalizeWhatsapp("300 123 4567"), "573001234567");
  assert.equal(normalizeWhatsapp("+57 300-123-4567"), "573001234567");
  assert.equal(normalizeWhatsapp("1234567"), "");
  assert.deepEqual(validateLead({ whatsapp: "3001234567", consent: true }, "both").lead, { email: null, whatsapp: "573001234567" });
  assert.ok(validateLead({ whatsapp: "3001234567" }, "both").errors.consent);
  assert.ok(validateLead({ consent: true }, "both").errors.whatsapp);
  assert.ok(validateLead({ email: "malo", consent: true }, "email").errors.email);
  // ask=email ignora el WhatsApp enviado
  assert.deepEqual(validateLead({ email: "A@B.co", whatsapp: "3001234567", consent: true }, "email").lead, { email: "a@b.co", whatsapp: null });
});

test("newRequestId: UUID v4 válido también sin crypto.randomUUID (http en red privada)", async () => {
  const { newRequestId } = await import("../src/lib/uuid.ts");
  const orig = crypto.randomUUID;
  Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
  try {
    const id = newRequestId();
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  } finally {
    Object.defineProperty(crypto, "randomUUID", { value: orig, configurable: true });
  }
});

test("WhatsApp del pedido: lleva todos los datos para la tienda", async () => {
  const { orderWhatsappText, whatsappLink } = await import("../src/lib/order.ts");
  const t = orderWhatsappText("LV-ABC123", {
    nombres: "Ana Pérez", telefono: "3001234567", departamento: "Valle del Cauca", municipio: "Santiago de Cali",
    direccion: "Calle 10 # 20-30", complemento: "Apto 201", correo: "ana@x.co", producto: "Camiseta tela fría",
  }, 23000);
  for (const s of ["LV-ABC123", "Camiseta tela fría", "23.000", "contra entrega", "Ana Pérez", "3001234567", "Calle 10 # 20-30 (Apto 201)", "Santiago de Cali, Valle del Cauca", "ana@x.co"])
    assert.ok(t.includes(s), s);
  assert.match(whatsappLink("573001112233", t), /^https:\/\/wa\.me\/573001112233\?text=/);
});

test("A-008: emojis cuentan como en la base, sin marcas de dirección, URLs largas rechazadas", () => {
  const e = normalizeExperience({ end: { notify: { consent: "🙂🙂🙂🙂🙂" } }, greeting: "Hola \u202Eevil" });
  assert.equal(e.end.notify.consent, defaultExperience().end.notify.consent); // 5 caracteres < 10 → por defecto
  assert.ok(validateExperience({ end: { notify: { consent: "🙂🙂🙂🙂🙂" } } }).consent);
  assert.ok(!/[\u202a-\u202e]/.test(e.greeting));
  const long = "https://x.co/" + "a".repeat(600);
  assert.equal(safeUrl(long), "");
  assert.match(validateExperience({ end: { storeUrl: long } }).storeUrl ?? "", /demasiado largo/);
  assert.equal(Array.from(normalizeExperience({ hostName: "😀".repeat(50) }).hostName).length, 40);
});

test("formulario: diseño normalizado (colores, fuente, campos obligatorios, contraste)", async () => {
  const { normalizeForm, contrast, normalizePixels } = await import("../src/lib/experience.ts");
  const f = normalizeForm({ flow: "tres", font: "comic", colors: { primary: "red", text: "#00FF00" }, radius: 99, fields: { nombres: { show: false, label: "Tu nombre" }, correo: { show: false } } });
  assert.equal(f.flow, "steps");
  assert.equal(f.font, "poppins"); // fuente inválida → la de la plantilla por defecto
  assert.equal(f.colors.primary, "#ff2d55");
  assert.equal(f.colors.text, "#00ff00");
  assert.equal(f.radius, 28);
  assert.deepEqual(f.fields.nombres, { label: "Tu nombre", show: true }); // obligatorio: no se puede ocultar
  assert.equal(f.fields.correo.show, false);
  assert.ok(contrast("#ffffff", "#000000") > 20);
  assert.ok(validateExperience({ form: { colors: { primary: "#ffffff", primaryText: "#fefefe" } } }).formColors);
  assert.deepEqual(normalizePixels({ meta: "123456789012345", tiktok: "c1a2b3c4d5e6f7g8h9i0", ga4: "g-abc123", adsConversion: "AW-123/x", extra: 1 }),
    { meta: "123456789012345", tiktok: "C1A2B3C4D5E6F7G8H9I0", ga4: "G-ABC123", adsConversion: "" });
});

test("conversiones del servidor: datos cifrados, mismo event_id y sin token no se envía nada", async () => {
  const { buildPayloads, sendPurchase, pixelCookies } = await import("../src/server/conversions.ts");
  const px = { meta: "123456789012345", tiktok: "C1A2B3C4D5E6F7G8H9I0", ga4: "G-ABC123", adsConversion: "" };
  const conv = { eventId: "ev-1", orderCode: "LV-1", valueCop: 60000, contentName: "Camiseta", quantity: 3, phone: "3001234567", email: "Ana@X.co",
    city: "Medellín", url: "https://live.x.co/v/a", ip: "1.2.3.4", userAgent: "UA", cookies: pixelCookies("_fbp=fb.1.1.2; _ttp=abc; _ga=GA1.1.111.222") };
  const b = buildPayloads(px, conv, 1_700_000_000_000);
  const raw = JSON.stringify(b);
  assert.ok(!raw.includes("3001234567") && !raw.toLowerCase().includes("ana@x.co")); // nunca en claro
  assert.equal(b.meta.data[0].event_id, "ev-1");
  assert.equal(b.tiktok.data[0].event_id, "ev-1");
  assert.equal(b.meta.data[0].user_data.fbp, "fb.1.1.2");
  assert.equal(b.ga4.client_id, "111.222");
  const calls: string[] = [];
  const f = (async (u: string, init: RequestInit) => { calls.push(u + " " + String(init.body).includes("access_token")); return new Response("{}", { status: 200 }); }) as unknown as typeof fetch;
  assert.deepEqual(await sendPurchase(px, conv, { fetch: f, env: {} }), []); // sin tokens: nada
  const r = await sendPurchase(px, conv, { fetch: f, env: { CAPI_META_123456789012345: "t1", CAPI_TIKTOK_C1A2B3C4D5E6F7G8H9I0: "t2", MP_GA4_G_ABC123: "t3" } });
  assert.deepEqual(r.map((x) => x[0]).sort(), ["ga4", "meta", "tiktok"]);
  assert.ok(calls.some((c) => c.startsWith("https://graph.facebook.com/v21.0/123456789012345/events true")));
  assert.ok(calls.every((c) => !c.split(" ")[0].includes("t1"))); // el token de Meta no va en la URL
});

test("upsell: permiso firmado, de un solo uso por pedido y con vencimiento", async () => {
  const { upsellToken, verifyUpsellToken, UPSELL_WINDOW_S } = await import("../src/server/upsellToken.ts");
  const id = "3e1bf1b0-adc4-4c95-93b1-9f36347d24fb";
  const t = upsellToken(id, 1_000_000);
  assert.equal(verifyUpsellToken(t, 1_000_000 + 1000), id);
  assert.equal(verifyUpsellToken(t, 1_000_000 + UPSELL_WINDOW_S * 1000 + 1), null); // vencido
  assert.equal(verifyUpsellToken(t.slice(0, -2) + "xx", 1_000_001), null); // alterado
  assert.equal(verifyUpsellToken(Buffer.from(`${id}.9999999999999`).toString("base64url") + ".abc"), null); // firma falsa
  const { normalizeForm } = await import("../src/lib/experience.ts");
  assert.equal(normalizeForm({ upsell: { enabled: true, productName: "Collar", offerCop: 30000, regularCop: 20000 } }).upsell.enabled, false); // oferta más cara que el precio normal
  assert.equal(normalizeForm({ upsell: { enabled: true, productName: "Collar", offerCop: 12900, regularCop: 25000 } }).upsell.enabled, true);
  assert.equal(normalizeForm({ layout: "one" }).flow, "compact"); // compatibilidad
});

test("D-47: contador de espectadores — rango por defecto, normalización y movimiento dentro del rango", async () => {
  const { normalizeExperience, validateExperience, defaultExperience } = await import("../src/lib/experience.ts");
  const { startViewers, nextViewers, formatViewers } = await import("../src/lib/liveFeed.ts");
  const d = defaultExperience().audience;
  assert.ok(d.enabled && d.min > 100 && d.max > d.min);
  assert.deepEqual(normalizeExperience({ audience: { enabled: true, min: 500, max: 100 } }).audience, { enabled: true, min: 100, max: 500 });
  assert.deepEqual(normalizeExperience({ audience: { min: -5, max: "x" } }).audience, d);
  assert.ok(validateExperience({ audience: { min: 500, max: 100 } }).audience);
  assert.equal(validateExperience({ audience: { min: 100, max: 500 } }).audience, undefined);
  let v = startViewers(100, 500, 0.5);
  assert.ok(v >= 100 && v <= 500);
  for (let i = 0; i < 2000; i++) {
    v = nextViewers(v, 100, 500);
    assert.ok(v >= 100 && v <= 500);
  }
  assert.equal(formatViewers(234), "234");
  assert.equal(formatViewers(1234), "1,2 mil");
});

test("D-51: corazones y botón de WhatsApp — valores por defecto y número normalizado", async () => {
  const { normalizeExperience, validateExperience, waPhone } = await import("../src/lib/experience.ts");
  const d = normalizeExperience({});
  assert.deepEqual(d.hearts, { enabled: true, simulate: true });
  assert.equal(d.waButton.enabled, true);
  assert.equal(d.waButton.phone, "");
  assert.equal(waPhone("300 123 4567"), "573001234567");
  assert.equal(waPhone("+57 300-123-4567"), "573001234567");
  assert.equal(waPhone("12345"), "");
  assert.ok(validateExperience({ waButton: { phone: "12345" } }).waButton);
  assert.equal(normalizeExperience({ waButton: { enabled: false, phone: "3001234567" } }).waButton.phone, "573001234567");
});

test("vitrina y oferta con cuenta regresiva (P-28): normaliza y limita", async () => {
  const { normalizeExperience, validateExperience, flashLeft, SHOWCASE_MAX_IMAGES } = await import("../src/lib/experience.ts");
  const e = normalizeExperience({
    showcase: { images: ["https://a.co/1.jpg", "http://x.co/2.jpg", "javascript:alert(1)", "https://a.co/1.jpg", ...Array.from({ length: 9 }, (_, i) => `https://a.co/${i + 3}.jpg`)], compareAtCop: -5, cardAt: "7", buyLabel: "" },
    flash: { enabled: true, minutes: 999, startAt: -3 },
  });
  assert.equal(e.showcase.images.length, SHOWCASE_MAX_IMAGES);
  assert.equal(e.showcase.images[0], "https://a.co/1.jpg");
  assert.ok(e.showcase.images.every((u) => u.startsWith("https://")));
  assert.equal(e.showcase.compareAtCop, 0);
  assert.equal(e.showcase.cardAt, 7);
  assert.equal(e.showcase.buyLabel, "Comprar");
  assert.deepEqual([e.flash.minutes, e.flash.startAt], [120, 0]);
  assert.ok(validateExperience({ showcase: { images: ["http://x.co/a.jpg"] } }).showcase);
  assert.equal(flashLeft(10, 0, 9 * 60_000), 60);
  assert.equal(flashLeft(10, 0, 10 * 60_000), null);
});

test("P-35: el texto de autorización del pedido por defecto nombra a la marca y a WhatsApp como canal de confirmación", () => {
  const c = defaultExperience().form.consent;
  assert.match(c, /\{marca\}/);
  assert.match(c, /WhatsApp/);
  assert.match(c, /confirmar/);
  assert.match(c, /Ley 1581/);
  assert.match(c, /Meta, TikTok y Google/); // D-57 se conserva
  assert.ok(legalText(c.replaceAll("{marca}", "Ropa Demo"))); // 10–700 caracteres, sin caracteres de control
});
