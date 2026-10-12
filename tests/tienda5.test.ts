// RESPUESTA-5 de la tienda (D-65): firma de los GET sin método, resumen compatible con su lector v1, N2 con
// `disponible` en el upsell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getSigned, matchBrand, sign } from "../src/server/tiendaSignature.ts";
import { importProduct, parseCatalog } from "../src/lib/catalog.ts";

test("R5 §1: los GET de la tienda firman «<X-Fecha>.<ruta con consulta>» SIN el método (vector calculado aparte)", () => {
  const u = new URL("http://live.test/api/integracion/lives?desde=2026-10-01&hasta=2026-10-11");
  const fecha = "2026-10-11T23:00:00Z";
  assert.equal(getSigned(u), "/api/integracion/lives?desde=2026-10-01&hasta=2026-10-11");
  const firma = sign("h".repeat(20), fecha, getSigned(u));
  assert.equal(firma, "e1762f19ec6dda1f19ae5b7bff6eba2c68743138fd30b33e215618ace00825d5");
  const brands = [{ id: "b1", storeKey: "ropademo" }];
  const env = { TIENDA_HMAC_ROPADEMO: "h".repeat(20) };
  assert.deepEqual(matchBrand(brands, firma, fecha, getSigned(u), env), brands[0]);
  // La forma con método (A3 de RESPUESTA-4, que la tienda retiró) ya no vale
  assert.equal(matchBrand(brands, "7b6d586bc7e339249d029e7fbe94cdca7432a3b79fe12641cf476669a5611731", fecha, getSigned(u), env), null);
});

const camiseta = (upsell: Record<string, unknown> | null) => ({
  productoId: "12", nombre: "Camiseta básica", imagen: null, disponibleLive: true, precioBase: 45000,
  variantes: [{ sku: "CAM-BAS-S", nombre: "Camiseta básica S", talla: "S", color: "", precio: 45000, disponible: true }],
  paquetes: [], upsell,
});
const gorra = { sku: "GOR-MED-01", nombre: "Gorra bordada", imagen: null, precio: 59900, precioOferta: 39900, activo: true };

test("R5 §2: N2 con `nombre` en la variante y `disponible` en el upsell; upsell agotado no se importa", () => {
  const [p] = parseCatalog([camiseta({ ...gorra, disponible: true })]);
  assert.equal(p.variantes[0].sku, "CAM-BAS-S");
  assert.equal(importProduct(p).upsell?.sku, "GOR-MED-01");
  const [q] = parseCatalog([camiseta({ ...gorra, disponible: false })]);
  const imp = importProduct(q);
  assert.equal(imp.upsell, null);
  assert.ok(imp.warnings.some((w) => /upsell.*agotado/i.test(w)), imp.warnings.join(" | "));
  // Sin el campo (forma de RESPUESTA-4): se trata como disponible
  assert.equal(importProduct(parseCatalog([camiseta(gorra)])[0]).upsell?.sku, "GOR-MED-01");
});
