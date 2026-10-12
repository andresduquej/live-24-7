import { test } from "node:test";
import assert from "node:assert/strict";
import { createSession, csvCell, revokeSession, hashPassword, sameOrigin, verifyPassword, verifySession } from "../src/server/auth.ts";
import { clientIp, readBody } from "../src/server/store.ts";
import { allow, _resetLimits } from "../src/lib/rateLimit.ts";
import { createMemoryStore } from "../src/server/memoryStore.ts";
import { toPublic } from "../src/server/publicCampaign.ts";

const SECRET = "x".repeat(64);

test("contraseña: correcta sí, incorrecta no, hash corrupto no", async () => {
  const h = hashPassword("una-clave-larga-123");
  assert.ok(h.startsWith("scrypt$"));
  assert.equal(await verifyPassword("una-clave-larga-123", h), true);
  assert.equal(await verifyPassword("otra", h), false);
  assert.equal(await verifyPassword("x", "basura"), false);
  assert.equal(await verifyPassword("x", undefined), false);
});

test("sesión: válida, alterada, vencida y con otro secreto", () => {
  const now = 1_000_000;
  const t = createSession(SECRET, "g1", now);
  assert.equal(verifySession(t, SECRET, now + 1000, "g1"), true);
  // Otra generación (contraseña o SESSION_EPOCH cambiados) → inválida (A-003 A3-03)
  assert.equal(verifySession(t, SECRET, now + 1000, "g2"), false);
  assert.equal(verifySession(t + "a", SECRET, now), false);
  assert.equal(verifySession(t.replace("admin", "admix"), SECRET, now), false);
  assert.equal(verifySession(t, SECRET, now + 9 * 3600_000), false);
  assert.equal(verifySession(t, "y".repeat(64), now), false);
  assert.equal(verifySession(t, "corto", now), false);
  assert.equal(verifySession(undefined, SECRET, now), false);
});

test("CSRF: solo mismo origen; con APP_ORIGIN manda el origen configurado", () => {
  const r = (h: Record<string, string>) => new Request("http://a.test/x", { method: "POST", headers: h });
  delete process.env.APP_ORIGIN;
  assert.equal(sameOrigin(r({ origin: "http://a.test", host: "a.test" })), true);
  assert.equal(sameOrigin(r({ origin: "http://evil.test", host: "a.test" })), false);
  assert.equal(sameOrigin(r({ host: "a.test" })), false);
  // x-forwarded-host ya no influye
  assert.equal(sameOrigin(r({ origin: "http://evil.test", host: "a.test", "x-forwarded-host": "evil.test" })), false);
  process.env.APP_ORIGIN = "https://live.andresduquelabs.com";
  assert.equal(sameOrigin(r({ origin: "https://live.andresduquelabs.com", host: "otro" })), true);
  assert.equal(sameOrigin(r({ origin: "http://live.andresduquelabs.com", host: "live.andresduquelabs.com" })), false);
  delete process.env.APP_ORIGIN;
});

test("IP del cliente: nunca el primer valor de x-forwarded-for (H-01)", () => {
  const r = (h: Record<string, string>) => new Request("http://a.test/x", { headers: h });
  const xff = { "x-forwarded-for": "6.6.6.6, 10.0.0.1", "x-real-ip": "9.9.9.9" };
  delete process.env.TRUSTED_PROXY;
  assert.equal(clientIp(r(xff)), "local");
  process.env.TRUSTED_PROXY = "vercel";
  assert.equal(clientIp(r(xff)), "9.9.9.9");
  process.env.TRUSTED_PROXY = "nginx";
  assert.equal(clientIp(r(xff)), "10.0.0.1");
  delete process.env.TRUSTED_PROXY;
});

test("límites separados por propósito y sin vaciado total (H-02)", () => {
  _resetLimits();
  for (let i = 0; i < 3; i++) allow("login:victima", 3, 60_000, 1000);
  assert.equal(allow("login:victima", 3, 60_000, 1001), false);
  for (let i = 0; i < 10_050; i++) allow(`ev:${i}`, 300, 60_000, 1002);
  assert.equal(allow("login:victima", 3, 60_000, 1003), false); // sigue bloqueado
  _resetLimits();
});

test("cuerpo con tope de tamaño (H-11)", async () => {
  const big = new Request("http://a.test/x", { method: "POST", body: "x".repeat(5000) });
  assert.equal(await readBody(big, 1000), null);
  const ok = new Request("http://a.test/x", { method: "POST", body: "hola" });
  assert.equal(await readBody(ok, 1000), "hola");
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
    code: "LV-00000001", campaignId: c.id, brandId: c.brandId, priceCop: 1, producto: "k", nombres: "Ana P",
    telefono: "3001234567", departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "",
  };
  const a = await s.createOrder({ ...base, requestId: "r1" });
  const b = await s.createOrder({ ...base, requestId: "r1" });
  assert.equal(a.created && !b.created && a.order.id === b.order.id, true);
  await s.createOrder({ ...base, requestId: "r2", code: "LV-00000002" });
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

test("sesión cerrada con Salir queda revocada (A-003 A3-03)", () => {
  const t = createSession(SECRET);
  assert.equal(verifySession(t, SECRET), true);
  revokeSession("basura", SECRET); // no válida: se ignora (A-004)
  assert.equal(verifySession(t, SECRET), true);
  revokeSession(t, SECRET);
  assert.equal(verifySession(t, SECRET), false);
});

test("login: reserva síncrona y devolución al acertar (A-003 A3-01, A-004)", async () => {
  const { allow: reserve, unrecord } = await import("../src/lib/rateLimit.ts");
  const k = "loginprueba:" + Math.random();
  // 15 intentos "en paralelo": se reservan antes de cualquier await → solo 10 pasan
  const passed = Array.from({ length: 15 }, () => reserve(k, 10, 60_000)).filter(Boolean).length;
  assert.equal(passed, 10);
  unrecord(k); // un acierto devuelve su reserva
  assert.equal(reserve(k, 10, 60_000), true);
  assert.equal(reserve(k, 10, 60_000), false);
});

test("sesión de medición: emitida por el servidor, firmada y con vencimiento (A-005 M-01)", async () => {
  const { issueEventSession, readEventSession } = await import("../src/server/eventSession.ts");
  const s = issueEventSession();
  assert.equal(readEventSession(s.token), s.id);
  assert.equal(readEventSession(s.token.replace(/.$/, (c) => (c === "A" ? "B" : "A"))), null);
  const [, issued, sig] = s.token.split(".");
  assert.equal(readEventSession(`00000000-0000-4000-8000-000000000000.${issued}.${sig}`), null); // id inventado
  assert.equal(readEventSession(s.token, Date.now() + 13 * 3600_000), null); // vencida
  assert.equal(readEventSession(undefined), null);
});

test("P-23: memoryStore reserva, libera y revoca igual que la base", async () => {
  const { createMemoryStore } = await import("../src/server/memoryStore.ts");
  const s = createMemoryStore();
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push(await s.reserveLoginAttempt("k", 2, 60_000));
  assert.deepEqual(ids.map((x) => x !== null), [true, true, false]);
  await s.releaseLoginAttempt(ids[0]!);
  assert.notEqual(await s.reserveLoginAttempt("k", 2, 60_000), null);
  await s.revokeSessionHash("h1", new Date(Date.now() + 1000));
  await s.revokeSessionHash("h2", new Date(Date.now() - 1000));
  assert.equal(await s.isSessionHashRevoked("h1"), true);
  assert.equal(await s.isSessionHashRevoked("h2"), false);
});
