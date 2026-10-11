import { test } from "node:test";
import assert from "node:assert/strict";
import { createSession, csvCell, hashPassword, sameOrigin, verifyPassword, verifySession } from "../src/server/auth.ts";
import { createMemoryStore } from "../src/server/memoryStore.ts";
import { toPublic } from "../src/server/publicCampaign.ts";

const SECRET = "x".repeat(64);

test("contraseña: correcta sí, incorrecta no, hash corrupto no", () => {
  const h = hashPassword("una-clave-larga-123");
  assert.ok(h.startsWith("scrypt$"));
  assert.equal(verifyPassword("una-clave-larga-123", h), true);
  assert.equal(verifyPassword("otra", h), false);
  assert.equal(verifyPassword("x", "basura"), false);
  assert.equal(verifyPassword("x", undefined), false);
});

test("sesión: válida, alterada, vencida y con otro secreto", () => {
  const now = 1_000_000;
  const t = createSession(SECRET, now);
  assert.equal(verifySession(t, SECRET, now + 1000), true);
  assert.equal(verifySession(t + "a", SECRET, now), false);
  assert.equal(verifySession(t.replace("admin", "admix"), SECRET, now), false);
  assert.equal(verifySession(t, SECRET, now + 13 * 3600_000), false);
  assert.equal(verifySession(t, "y".repeat(64), now), false);
  assert.equal(verifySession(t, "corto", now), false);
  assert.equal(verifySession(undefined, SECRET, now), false);
});

test("CSRF: solo mismo origen", () => {
  const r = (h: Record<string, string>) => new Request("http://a.test/x", { method: "POST", headers: h });
  assert.equal(sameOrigin(r({ origin: "http://a.test", host: "a.test" })), true);
  assert.equal(sameOrigin(r({ origin: "http://evil.test", host: "a.test" })), false);
  assert.equal(sameOrigin(r({ host: "a.test" })), false);
});

test("CSV: comillas escapadas y fórmulas neutralizadas", () => {
  assert.equal(csvCell('Ana "La" Pérez'), '"Ana ""La"" Pérez"');
  assert.equal(csvCell("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
  assert.equal(csvCell("+57300"), `"'+57300"`);
  assert.equal(csvCell(null), '""');
});

test("memoria: pedido idempotente, paginación y estado", async () => {
  const s = createMemoryStore();
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const base = {
    code: "LV-1", campaignId: c.id, brandId: c.brandId, priceCop: 1, producto: "k", nombres: "Ana P",
    telefono: "3001234567", departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "",
  };
  const a = await s.createOrder({ ...base, requestId: "r1" });
  const b = await s.createOrder({ ...base, requestId: "r1" });
  assert.equal(a.created && !b.created && a.order.id === b.order.id, true);
  await s.createOrder({ ...base, requestId: "r2", code: "LV-2" });
  assert.equal((await s.listOrders(1, 1)).items.length, 1);
  assert.equal((await s.listOrders(1, 1)).total, 2);
  assert.equal(await s.setOrderStatus(a.order.id, "entregado"), true);
  assert.equal(await s.setOrderStatus("nada", "entregado"), false);
});

test("la campaña pública no expone ids internos", async () => {
  const s = createMemoryStore();
  const pub = toPublic((await s.getPublishedCampaign("demo-bebes"))!) as Record<string, unknown>;
  assert.equal("id" in pub, false);
  assert.equal("brandId" in pub, false);
});
