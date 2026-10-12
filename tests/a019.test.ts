// Regresión de la auditoría A-019 que no necesita base: zonas de la tienda cuando no responde.
import { test } from "node:test";
import assert from "node:assert/strict";
const { getZones, clearZonesCache, tiendaConfig } = await import(`../src/server/tienda.ts`);

test("A19-05: si la tienda no responde, las zonas no se vuelven a pedir durante 60 s (el editor y el formulario no esperan 4 s cada vez)", async () => {
  clearZonesCache();
  const cfg = tiendaConfig("a19z", { TIENDA_URL: "https://tienda.example", TIENDA_TOKEN_A19Z: "tok" })!;
  let calls = 0;
  const down = (async () => {
    calls++;
    throw new Error("caída");
  }) as unknown as typeof fetch;
  const t0 = Date.now();
  assert.equal(await getZones(cfg, { fetch: down, now: t0 }), null);
  assert.equal(await getZones(cfg, { fetch: down, now: t0 + 30_000 }), null);
  assert.equal(calls, 1); // dentro de los 60 s no se vuelve a esperar a la tienda
  assert.equal(await getZones(cfg, { fetch: down, now: t0 + 61_000 }), null);
  assert.equal(calls, 2);
  // Cuando vuelve a responder, sus zonas se usan normalmente.
  const ok = (async () => (calls++, new Response(JSON.stringify({ version: "v1", excluidos: ["88"] }), { status: 200 }))) as unknown as typeof fetch;
  assert.equal((await getZones(cfg, { fetch: ok, now: t0 + 122_000 }))?.version, "v1");
  assert.equal(calls, 3);
});
