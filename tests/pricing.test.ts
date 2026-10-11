import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeOptions, packChoices, parseTiers, quote, validateItems, validateOptions, itemsText } from "../src/lib/pricing.ts";
import { orderWhatsappText } from "../src/lib/order.ts";

const opts = normalizeOptions({ sizes: ["SM", "LXL", "sm"], colors: ["Negro", "Blanco"], tiers: [{ qty: 3, totalCop: 60000, label: "Pack x3" }, { qty: 6, totalCop: 108000 }] }, 23000);

test("pack: normaliza, sin duplicados y nunca más caro que sueltas", () => {
  assert.deepEqual(opts.sizes, ["SM", "LXL"]);
  assert.equal(opts.tiers[1].label, "Pack x6");
  assert.equal(normalizeOptions({ tiers: [{ qty: 3, totalCop: 99000 }] }, 23000).tiers.length, 0); // 99.000 > 3 × 23.000
  assert.equal(normalizeOptions({ tiers: [{ qty: 1, totalCop: 1000 }, { qty: 99, totalCop: 1000 }] }, 23000).tiers.length, 0);
  assert.ok(validateOptions({ sizes: [], colors: [], tiers: [{ qty: 3, totalCop: 99000, label: "x" }] }, 23000));
});

test("pack: el precio sale de la configuración (subtotal, descuento, total)", () => {
  assert.deepEqual(quote(opts, 23000, 3), { qty: 3, unitCop: 23000, subtotalCop: 69000, discountCop: 9000, totalCop: 60000, label: "Pack x3" });
  assert.equal(quote(opts, 23000, 1)!.totalCop, 23000);
  assert.equal(quote(opts, 23000, 2), null); // cantidad no ofrecida
  assert.deepEqual(packChoices(opts, 23000).map((q) => q.qty), [1, 3, 6]);
});

test("pack: una talla y un color válidos por unidad", () => {
  assert.equal(validateItems(opts, 3, [{ size: "SM", color: "Negro" }, { size: "LXL", color: "Blanco" }]).error, "Elige talla y color de cada unidad");
  assert.match(validateItems(opts, 1, [{ size: "XXL", color: "Negro" }]).error ?? "", /talla/);
  assert.match(validateItems(opts, 1, [{ size: "SM", color: "Rosado" }]).error ?? "", /color/);
  assert.equal(validateItems(opts, 2 as never, "basura").error, "Elige talla y color de cada unidad");
  const ok = validateItems(opts, 3, Array(3).fill({ size: "SM", color: "Negro", extra: "<script>" }));
  assert.equal(ok.error, null);
  assert.deepEqual(ok.items[0], { size: "SM", color: "Negro" });
  assert.deepEqual(validateItems(normalizeOptions({}, 1000), 1, undefined), { items: [], error: null });
});

test("pack: editor y mensaje de WhatsApp", () => {
  const p = parseTiers("3 = 60.000 Pack x3\n6=$108000\nmal");
  assert.deepEqual(p.tiers.map((t) => [t.qty, t.totalCop, t.label]), [[3, 60000, "Pack x3"], [6, 108000, "Pack x6"]]);
  assert.equal(p.errors.length, 1);
  const items = [{ size: "SM", color: "Negro" }, { size: "LXL", color: "Blanco" }, { size: "SM", color: "Blanco" }];
  assert.equal(itemsText(items), "1) SM · Negro\n2) LXL · Blanco\n3) SM · Blanco");
  const t = orderWhatsappText("LV-1", { nombres: "Ana Pérez", telefono: "3001234567", departamento: "Antioquia", municipio: "Medellín", direccion: "Cra 1 # 2-3", complemento: "", correo: "", producto: "Camiseta" }, quote(opts, 23000, 3)!, items);
  for (const s of ["Pack x3 (3 unidades)", "1) SM · Negro", "3) SM · Blanco", "*Subtotal:* $ 69.000", "*Descuento:* − $ 9.000", "*Total:* $ 60.000"]) assert.ok(t.includes(s), s);
});
