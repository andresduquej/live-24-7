import { test } from "node:test";
import assert from "node:assert/strict";
import { visibleComments } from "../src/lib/campaigns.ts";
import { municipioOptions, normalizeOrder, validateOrder } from "../src/lib/order.ts";
import { allow, _resetLimits } from "../src/lib/rateLimit.ts";

const comments = [
  { t: 2, name: "A", text: "uno" },
  { t: 6, name: "A", text: "dos" },
  { t: 12, name: "B", text: "tres" },
];

test("comentarios siguen el tiempo del reproductor", () => {
  assert.deepEqual(visibleComments(comments, 0), []);
  assert.deepEqual(visibleComments(comments, 6).map((c) => c.text), ["uno", "dos"]);
  // salto hacia atrás: desaparecen los posteriores
  assert.deepEqual(visibleComments(comments, 3).map((c) => c.text), ["uno"]);
  assert.deepEqual(visibleComments(comments, 99, 2).map((c) => c.text), ["dos", "tres"]);
});

const ok = {
  nombres: "Ana Pérez",
  telefono: "300 123 4567",
  departamento: "Antioquia",
  municipio: "Medellín",
  direccion: "Calle 10 # 20-30",
  complemento: "",
  producto: "Kit",
  correo: "",
};

test("pedido válido sin correo", () => {
  assert.deepEqual(validateOrder(normalizeOrder(ok)), {});
});

test("pedido inválido marca los campos", () => {
  const e = validateOrder(normalizeOrder({ ...ok, nombres: "Ana", telefono: "12345", correo: "x@" }));
  assert.ok(e.nombres && e.telefono && e.correo);
});

test("recorta textos largos y descarta tipos raros", () => {
  const o = normalizeOrder({ ...ok, direccion: "x".repeat(500), producto: 5 as unknown as string });
  assert.equal(o.direccion.length, 160);
  assert.equal(o.producto, "");
});

test("departamento y municipio deben existir en DIVIPOLA", () => {
  assert.deepEqual(validateOrder(normalizeOrder({ ...ok, municipio: "Bogotá" })).municipio, "Elige el municipio");
  assert.ok(validateOrder(normalizeOrder({ ...ok, departamento: "Narnia" })).departamento);
});

test("límite de envíos: 5 por ventana", () => {
  _resetLimits();
  const k = "ip-test", t = 1_000_000;
  for (let i = 0; i < 5; i++) assert.equal(allow(k, 5, 60_000, t + i), true);
  assert.equal(allow(k, 5, 60_000, t + 10), false);
  assert.equal(allow(k, 5, 60_000, t + 61_000), true);
});

test("Bogotá con mayúsculas correctas", () => {
  assert.deepEqual(validateOrder(normalizeOrder({ ...ok, departamento: "Bogotá, D.C.", municipio: "Bogotá, D.C." })), {});
});

test("Cali aparece como Cali y guarda el nombre oficial", () => {
  const cali = municipioOptions("Valle del Cauca").find((m) => m.label.startsWith("Cali"));
  assert.deepEqual(cali, { value: "Santiago de Cali", label: "Cali (Santiago de Cali)" });
  assert.deepEqual(validateOrder(normalizeOrder({ ...ok, departamento: "Valle del Cauca", municipio: cali!.value })), {});
});
