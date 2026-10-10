import { test } from "node:test";
import assert from "node:assert/strict";
import { visibleComments } from "../src/lib/campaigns.ts";
import { normalizeOrder, validateOrder } from "../src/lib/order.ts";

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
