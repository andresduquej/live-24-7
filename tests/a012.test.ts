// Regresión de la auditoría A-012 (checkout).
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createSupabaseStore } from "../src/server/supabaseStore.ts";
import { getPolicy, clearPolicyCache } from "../src/server/tienda.ts";
import { legalText, textHash, validateExperience } from "../src/lib/experience.ts";

const url = process.env.TEST_REST_URL;
const opts = { skip: !url && "TEST_REST_URL no definido" };
const CONSENT = { text: "Autorizo el tratamiento de mis datos (prueba)", version: "0123456789ab", at: new Date().toISOString() };

test("A12-01: la política de la tienda se normaliza y, si no cabe en la base, no se usa", async () => {
  const cfg = { key: "a012", url: "http://127.0.0.1:1", token: "t" };
  const reply = (texto: string) => (async () => new Response(JSON.stringify({ texto, version: "v1" }), { status: 200 })) as typeof fetch;
  clearPolicyCache();
  assert.equal((await getPolicy(cfg, { fetch: reply("Autorizo a la tienda.\n\nSegún su política\tvigente."), force: true }))?.texto, "Autorizo a la tienda. Según su política vigente.");
  clearPolicyCache();
  assert.equal(await getPolicy(cfg, { fetch: reply("x".repeat(701)), force: true }), null);
  assert.equal(legalText("a".repeat(700))?.length, 700);
  assert.equal(legalText("corto"), null);
  // El editor no deja guardar un texto que, con el nombre de la marca, pase de 700
  assert.ok(validateExperience({ form: { consent: "{marca} ".repeat(75) } }).consent);
});

test("A12-05: huella del texto mostrado, igual en navegador y servidor", () => {
  assert.equal(textHash("Autorizo a Ropa Demo"), textHash("Autorizo a Ropa Demo"));
  assert.notEqual(textHash("Autorizo a Ropa Demo"), textHash("Autorizo a Ropa Demo."));
  assert.match(textHash("ñ😀"), /^[0-9a-f]{8}$/);
});

test("A12-02: tras «No, gracias» o con la conversión enviada, el upsell ya no se agrega; la ventana es la del pedido", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const mk = async (upsellUntil: string | null) => {
    const requestId = randomUUID();
    const { order } = await s.createOrder({
      requestId, code: "LV-" + requestId.slice(0, 8).toUpperCase(), campaignId: c.id, brandId: c.brandId, priceCop: 99900, producto: c.product.name,
      nombres: "Ana Pérez", telefono: "3001234567", departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 10 # 20-30", complemento: "", correo: "", consent: CONSENT, upsellUntil,
    });
    return order;
  };
  const inTen = new Date(Date.now() + 600_000).toISOString();
  const a = await mk(inTen);
  await s.declineUpsell(a.id);
  assert.equal(await s.addUpsell(a.id, "Collar", 12900, 900), null);
  const b = await mk(inTen);
  assert.notEqual(await s.claimConversion(b.id), null);
  assert.equal(await s.addUpsell(b.id, "Collar", 12900, 900), null);
  const v = await mk(new Date(Date.now() - 1000).toISOString()); // ventana del pedido ya vencida, aunque la campaña dé 900 s
  assert.equal(await s.addUpsell(v.id, "Collar", 12900, 900), null);
  const ok = await mk(inTen);
  assert.equal(await s.addUpsell(ok.id, "Collar", 12900, 900), 99900 + 12900);
  assert.equal(await s.addUpsell(ok.id, "Collar", 12900, 900), null); // una sola vez
});

test("resumen de lives por marca (sección «🔴 Live» de la tienda): solo su marca y cifras agregadas", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const rows = await s.brandLiveSummary(c.brandId, new Date(Date.now() - 86_400_000), new Date(Date.now() + 60_000));
  const me = rows.find((r) => r.slug === "demo-bebes")!;
  assert.ok(me && me.pedidos >= 1 && me.ventasCop >= 99900);
  assert.deepEqual(Object.keys(me).sort(), ["creado", "estado", "nombre", "pedidos", "slug", "upsellPct", "ventasCop", "visitas"]);
  assert.equal((await s.brandLiveSummary(randomUUID(), new Date(0), new Date())).length, 0);
});

test("A13-10: el texto legal se valida con el nombre de marca más largo (80)", () => {
  // «{marca} » + 630: con una marca de 60 caben (691), con 80 no (711)
  const t = "{marca} " + "x".repeat(630);
  assert.ok(validateExperience({ form: { consent: t } }).consent);
});
