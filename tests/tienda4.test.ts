// RESPUESTA-4 de la tienda: sesión de editor por marca (A8), resumen de lives v2 (A1/A2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createSession, sessionRole, verifySession, EDITOR_SECONDS } from "../src/server/auth.ts";
import { ssoSignature } from "../src/server/sso.ts";
import { createSupabaseStore } from "../src/server/supabaseStore.ts";

const url = process.env.TEST_REST_URL;
const opts = { skip: !url && "TEST_REST_URL no definido" };
const SECRET = "s".repeat(40);

test("A8: la sesión de editor queda limitada a su marca y no pasa como operador", () => {
  const b = randomUUID();
  const ed = createSession(SECRET, "g1", Date.now(), { brandId: b });
  assert.deepEqual(sessionRole(ed, SECRET, Date.now(), "g1"), { brandId: b });
  assert.equal(verifySession(ed, SECRET, Date.now(), "g1"), false); // pedidos, chat, contactos, métricas: no
  assert.equal(sessionRole(ed, SECRET, Date.now() + EDITOR_SECONDS * 1000 + 1, "g1"), null); // 2 h
  assert.equal(sessionRole(ed, SECRET, Date.now(), "g2"), null);
  const adm = createSession(SECRET, "g1");
  assert.equal(sessionRole(adm, SECRET, Date.now(), "g1"), "admin");
  // No se puede cambiar la marca del token sin la firma
  const [, ...rest] = ed.split(".");
  assert.equal(sessionRole(`ed-${randomUUID()}.${rest.join(".")}`, SECRET, Date.now(), "g1"), null);
  assert.throws(() => createSession(SECRET, "g1", Date.now(), { brandId: "x.y" }));
});

test("A8: firma del acceso desde la tienda", () => {
  const f = ssoSignature("k".repeat(40), "ropademo", "1760000000", "a".repeat(32));
  assert.match(f, /^[0-9a-f]{64}$/);
  assert.notEqual(f, ssoSignature("k".repeat(40), "otra", "1760000000", "a".repeat(32)));
});

test("resumen v2: sin dinero, con pedidos que se quedaron en Live", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const rows = await s.brandLiveSummaryV2(c.brandId, new Date(Date.now() - 86_400_000), new Date(Date.now() + 60_000));
  const me = rows.find((r) => r.slug === "demo-bebes")!;
  assert.ok(me);
  assert.equal(me.campanaId, c.id);
  assert.deepEqual(Object.keys(me).sort(), ["actualizado", "campanaId", "estado", "nombre", "porRevisar", "rechazadosTienda", "sinEnviar", "slug", "visitas"]);
  assert.ok(!Number.isNaN(Date.parse(me.actualizado)));
  assert.equal((await s.brandLiveSummaryV2(randomUUID(), new Date(0), new Date())).length, 0);
});
