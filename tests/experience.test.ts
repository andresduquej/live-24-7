import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultExperience, normalizeExperience, safeUrl, validateExperience, viewerName, fill } from "../src/lib/experience.ts";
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
