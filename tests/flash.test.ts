// Cuenta regresiva configurable (D-60).
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeExperience, flashExtraCop, flashLoopLeft } from "../src/lib/experience.ts";
import { afterFlash, quote } from "../src/lib/pricing.ts";
import { flashActive, flashToken, verifyFlashToken, FLASH_GRACE_MS, newVisitorId, readVisitor, visitorCookie, VISITOR_COOKIE } from "../src/server/flashToken.ts";

test("modo «reinicia»: al llegar a cero vuelve a empezar", () => {
  assert.equal(flashLoopLeft(10, 0, 0), 600);
  assert.equal(flashLoopLeft(10, 0, 599_000), 1);
  assert.equal(flashLoopLeft(10, 0, 600_000), 600);
  assert.equal(flashLoopLeft(10, 0, 601_000), 599);
});

test("modo «precio»: recargo por unidad solo si el precio de después es mayor", () => {
  const f = normalizeExperience({ flash: { enabled: true, mode: "precio", afterPriceCop: 29900 } }).flash;
  assert.equal(flashExtraCop(f, 23000), 6900);
  assert.equal(flashExtraCop({ ...f, afterPriceCop: 20000 }, 23000), 0);
  assert.equal(flashExtraCop({ ...f, mode: "reinicia" }, 23000), 0);
  assert.equal(normalizeExperience({ flash: { mode: "otro" } }).flash.mode, "reinicia");
});

test("al vencer, cada unidad sube y el pack conserva su descuento (cuadra con la base)", () => {
  const o = { sizes: [], colors: [], tiers: [{ qty: 3, totalCop: 60000, label: "Pack x3" }] };
  const q = afterFlash(quote(o, 23000, 3)!, 6900);
  assert.equal(q.totalCop, 60000 + 3 * 6900);
  assert.equal(q.unitCop, 29900);
  assert.equal(q.qty * q.unitCop - q.discountCop, q.totalCop); // total = unidades × precio − descuento
  assert.deepEqual(afterFlash(quote(o, 23000, 1)!, 0), quote(o, 23000, 1));
});

test("permiso firmado: de esa campaña, con margen de 2 min, y no se puede alterar", () => {
  const ends = Date.now() + 60_000;
  const v = newVisitorId();
  const t = flashToken("camp-1", ends, v);
  assert.equal(verifyFlashToken(t, "camp-1", v), ends);
  assert.equal(verifyFlashToken(t, "camp-2", v), null);
  const [p, sig] = t.split(".");
  const forged = Buffer.from(`camp-1.${ends + 3_600_000}`).toString("base64url") + "." + sig;
  assert.equal(verifyFlashToken(forged, "camp-1", v), null);
  assert.equal(verifyFlashToken(p, "camp-1", v), null);
  assert.equal(flashActive(t, "camp-1", v, ends + FLASH_GRACE_MS), true);
  assert.equal(flashActive(t, "camp-1", v, ends + FLASH_GRACE_MS + 1), false);
  assert.equal(flashActive(undefined, "camp-1", v), false);
});

test("A15-01: el permiso solo vale con la cookie del visitante que lo pidió", () => {
  const ends = Date.now() + 60_000;
  const a = newVisitorId(), b = newVisitorId();
  const t = flashToken("camp-1", ends, a);
  assert.equal(verifyFlashToken(t, "camp-1", a), ends);
  assert.equal(verifyFlashToken(t, "camp-1", b), null); // compartido con otra persona
  assert.equal(verifyFlashToken(t, "camp-1", null), null); // sin cookie
  assert.equal(flashActive(t, "camp-1", b), false);
  assert.ok(!Buffer.from(t.split(".")[0], "base64url").toString().includes(a)); // lleva el hash, no la cookie
  // Un permiso de antes (sin visitante) ya no vale
  const legacy = Buffer.from(`camp-1.${ends}`).toString("base64url");
  assert.equal(verifyFlashToken(`${legacy}.${t.split(".")[1]}`, "camp-1", a), null);
});

test("A15-01: cookie del visitante aleatoria, HttpOnly, solo /api, y se lee de la cabecera Cookie", () => {
  const v = newVisitorId();
  assert.match(v, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(v, newVisitorId());
  const c = visitorCookie(v, true);
  assert.ok(c.startsWith(`${VISITOR_COOKIE}=${v};`), c);
  for (const attr of ["HttpOnly", "SameSite=Lax", "Path=/api", "Secure"]) assert.ok(c.split("; ").includes(attr), attr);
  assert.ok(Number(/Max-Age=(\d+)/.exec(c)?.[1]) > 24 * 3600); // dura más que el permiso guardado (24 h)
  assert.ok(!visitorCookie(v, false).includes("Secure"));
  assert.equal(readVisitor(`a=1; ${VISITOR_COOKIE}=${v}; b=2`), v);
  assert.equal(readVisitor(`${VISITOR_COOKIE}=corto`), null);
  assert.equal(readVisitor(`x${VISITOR_COOKIE}=${v}`), null);
  assert.equal(readVisitor(null), null);
});
