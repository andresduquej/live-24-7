// N1 (zonas sin envío de la tienda) y N2 ampliado (catálogo para el live).
import { test } from "node:test";
import assert from "node:assert/strict";
import { startSim } from "../scripts/tienda-sim.ts";
import { clearZonesCache, getCatalog, getZones, zonesToCoverage } from "../src/server/tienda.ts";
import { importProduct, parseCatalog } from "../src/lib/catalog.ts";
import { coverageAllows, departamentosFor, normalizeCoverage } from "../src/lib/order.ts";
import { quote, withExtras, missingSkus } from "../src/lib/pricing.ts";

test("N1: códigos DIVIPOLA → cobertura de Live", () => {
  const c = zonesToCoverage(["88", "05001", "99999", "xx"]);
  assert.ok(c.includes("Archipiélago de San Andrés, Providencia y Santa Catalina") || c.some((k) => k.startsWith("Archipi") || k.includes("San Andrés")));
  assert.ok(c.includes("Antioquia|Medellín"));
  assert.equal(c.length, 2);
  const cov = normalizeCoverage({ excluded: c });
  assert.equal(coverageAllows(cov, "Antioquia", "Medellín"), false);
  assert.equal(coverageAllows(cov, "Antioquia", "Envigado"), true);
  assert.ok(!departamentosFor(cov).some((d) => d.includes("San Andrés")));
});

test("N1 y N2 contra el simulador de la tienda", async () => {
  const sim = await startSim({ port: 0 });
  try {
    clearZonesCache();
    const cfg = { url: sim.url, token: "tok-sim", key: "ropademo" };
    const z = await getZones(cfg, { force: true });
    assert.ok(z && z.excluded.length === 1 && z.version);
    const all = await getCatalog(cfg);
    assert.equal(all?.length, 2);
    assert.equal((await getCatalog(cfg, { upsell: true }))?.length, 1);
    assert.equal(await getCatalog({ ...cfg, token: "malo" }), null);
    const im = importProduct(all!.find((p) => p.nombre === "Camiseta tela fría")!);
    assert.equal(im.priceCop, 23000);
    assert.deepEqual(im.options.sizeExtra, { XXL: 5000, XXXL: 8000 });
    assert.equal(missingSkus(im.options).length, 0);
    assert.equal(im.upsell?.precioOferta, 12900);
    assert.ok(im.warnings.some((w) => w.includes("Agotado")));
    // Los precios importados cuadran con la tienda: pack x3 con una XXL = 60000 + 5000
    const q = withExtras(quote(im.options, im.priceCop, 3)!, im.options, [{ size: "S", color: "Negro" }, { size: "M", color: "Negro" }, { size: "XXL", color: "Negro" }]);
    assert.equal(q.totalCop, 65000);
  } finally {
    await sim.close();
  }
});

test("N2: la respuesta de la tienda se valida (no se confía a ciegas)", () => {
  const ok = { nombre: "X", precioBase: 1000, disponibleLive: true, variantes: [{ sku: "A-1", talla: "S", color: "", precio: 1000, disponible: true }], paquetes: [], upsell: null };
  assert.equal(parseCatalog([ok, { ...ok, disponibleLive: false }, { ...ok, precioBase: -1 }, { ...ok, nombre: "" }, "x", null]).length, 1);
  const bad = parseCatalog([{ ...ok, imagen: "javascript:alert(1)", variantes: [{ sku: "a b<", talla: "S", color: "", precio: 1000, disponible: true }] }])[0];
  assert.equal(bad.imagen, null);
  assert.equal(bad.variantes.length, 0);
  assert.deepEqual(parseCatalog({ no: "lista" }), []);
});

test("A16-02: si la tienda no responde, las zonas guardadas valen hasta 7 días; después ya no", async () => {
  clearZonesCache();
  const cfg = { url: "http://api:3000", token: "t", key: "a16zonas" };
  const okF = (async () => new Response(JSON.stringify({ version: "v1", excluidos: ["88"] }), { status: 200 })) as unknown as typeof fetch;
  const bad = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
  const t0 = Date.now();
  assert.ok((await getZones(cfg, { fetch: okF, force: true, now: t0 }))?.excluded.length);
  assert.ok((await getZones(cfg, { fetch: bad, force: true, now: t0 + 6 * 86_400_000 }))?.excluded.length);
  assert.equal(await getZones(cfg, { fetch: bad, force: true, now: t0 + 7 * 86_400_000 + 1 }), null);
  clearZonesCache();
});

test("P-49: etiquetas de las zonas sin envío para el editor: municipio (departamento) o departamento entero, ordenadas y sin repetir", async () => {
  const { coverageLabels } = await import("../src/lib/order.ts");
  assert.deepEqual(zonesToCoverage(["91001"]), ["Amazonas|Leticia"]); // precondición: código DIVIPOLA de Leticia
  const [sa] = zonesToCoverage(["88"]);
  const want = ["Leticia (Amazonas)", `${sa} (todo el departamento)`].sort((a, b) => a.localeCompare(b, "es"));
  assert.deepEqual(coverageLabels(zonesToCoverage(["91001", "88", "91001"])), want);
  assert.deepEqual(coverageLabels(["Amazonas|Leticia", "Amazonas"]), ["Amazonas (todo el departamento)"]); // el departamento entero cubre al municipio
  assert.deepEqual(coverageLabels(["Narnia", "Amazonas|Gotham"]), []);
});

test("P-49: zonas de la tienda para el editor: sin integrar → undefined; tienda caída sin zonas conocidas → null; si responde, su lista", async () => {
  const { storeZonesForBrand } = await import("../src/server/storePolicy.ts");
  clearZonesCache();
  assert.equal(await storeZonesForBrand(null), undefined);
  const sim = await startSim({ port: 0 });
  try {
    assert.deepEqual(await storeZonesForBrand("p49", { TIENDA_URL: sim.url, TIENDA_TOKEN_P49: "tok-sim" }), zonesToCoverage(["88"]));
  } finally {
    await sim.close();
  }
  clearZonesCache();
  assert.equal(await storeZonesForBrand("p49", { TIENDA_URL: "http://127.0.0.1:9", TIENDA_TOKEN_P49: "t" }), null);
});
