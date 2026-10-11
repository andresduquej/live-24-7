// Zonas de envío (D-55): lo excluido no aparece en el formulario y el servidor lo rechaza.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coverageAllows, departamentosFor, municipioOptions, normalizeCoverage, validateOrder, normalizeOrder } from "../src/lib/order.ts";
import { normalizeExperience, validateExperience } from "../src/lib/experience.ts";

const SA = "Archipiélago de San Andrés, Providencia y Santa Catalina";

test("excluir un departamento lo quita del formulario", () => {
  const c = normalizeCoverage({ excluded: [SA] });
  assert.ok(!departamentosFor(c).includes(SA));
  assert.equal(departamentosFor(c).length, departamentosFor().length - 1);
  assert.equal(municipioOptions(SA, c).length, 0);
});

test("excluir municipios sueltos; si se apagan todos, el departamento desaparece", () => {
  const all = municipioOptions("Amazonas").map((m) => `Amazonas|${m.value}`);
  const one = normalizeCoverage({ excluded: [all[0]] });
  assert.equal(municipioOptions("Amazonas", one).length, all.length - 1);
  assert.ok(departamentosFor(one).includes("Amazonas"));
  assert.ok(!departamentosFor(normalizeCoverage({ excluded: all })).includes("Amazonas"));
});

test("normaliza: ignora claves inválidas y municipios de un departamento ya excluido", () => {
  const c = normalizeCoverage({ excluded: ["Narnia", "Antioquia|Gotham", "Antioquia", "Antioquia|Medellín", 5, "a|b|c"] });
  assert.deepEqual(c.excluded, ["Antioquia"]);
});

test("el pedido a una zona excluida se rechaza", () => {
  const c = normalizeCoverage({ excluded: [SA] });
  const o = normalizeOrder({ nombres: "Ana Pérez", telefono: "3001234567", departamento: SA, municipio: "San Andrés", direccion: "Calle 1 # 2-3", producto: "x" });
  assert.match(validateOrder(o, c).municipio ?? "", /no hacemos envíos/);
  assert.equal(validateOrder(o).municipio, undefined);
  assert.equal(coverageAllows(c, "Antioquia", "Medellín"), true);
});

test("la experiencia guarda la cobertura y exige al menos un municipio", () => {
  assert.deepEqual(normalizeExperience({ form: { coverage: { excluded: [SA] } } }).form.coverage.excluded, [SA]);
  const todos = departamentosFor();
  assert.ok(validateExperience({ form: { coverage: { excluded: todos } } }).coverage);
});
