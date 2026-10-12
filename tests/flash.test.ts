// Cuenta regresiva configurable (D-60).
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeExperience, flashExtraCop, flashLoopLeft } from "../src/lib/experience.ts";
import { afterFlash, quote } from "../src/lib/pricing.ts";
import { flashActive, flashToken, verifyFlashToken, FLASH_GRACE_MS } from "../src/server/flashToken.ts";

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
  const t = flashToken("camp-1", ends);
  assert.equal(verifyFlashToken(t, "camp-1"), ends);
  assert.equal(verifyFlashToken(t, "camp-2"), null);
  const [p, sig] = t.split(".");
  const forged = Buffer.from(`camp-1.${ends + 3_600_000}`).toString("base64url") + "." + sig;
  assert.equal(verifyFlashToken(forged, "camp-1"), null);
  assert.equal(verifyFlashToken(p, "camp-1"), null);
  assert.equal(flashActive(t, "camp-1", ends + FLASH_GRACE_MS), true);
  assert.equal(flashActive(t, "camp-1", ends + FLASH_GRACE_MS + 1), false);
  assert.equal(flashActive(undefined, "camp-1"), false);
});
