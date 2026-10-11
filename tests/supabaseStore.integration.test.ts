// Prueba contra PostgREST real (local en Docker). Se omite si no hay URL de prueba.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createSupabaseStore } from "../src/server/supabaseStore.ts";

const url = process.env.TEST_REST_URL;
const opts = { skip: !url && "TEST_REST_URL no definido" };

test("campaña publicada con producto, marca y comentarios ordenados", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = await s.getPublishedCampaign("demo-bebes");
  assert.ok(c);
  assert.equal(c.product.priceCop, 99900);
  assert.equal(c.comments.length, 5);
  assert.deepEqual(c.comments.map((x) => x.t), [2, 6, 12, 20, 30]);
  assert.equal(await s.getPublishedCampaign("no-existe"), null);
});

test("pedido idempotente, listado paginado y cambio de estado", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const requestId = randomUUID();
  const order = {
    requestId, code: "LV-" + requestId.slice(0, 8).toUpperCase(), campaignId: c.id, brandId: c.brandId,
    priceCop: 99900, producto: c.product.name, nombres: "Ana Pérez", telefono: "3001234567",
    departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 10 # 20-30", complemento: "", correo: "",
  };
  const a = await s.createOrder(order);
  const b = await s.createOrder(order);
  assert.equal(a.created, true);
  assert.equal(b.created, false);
  assert.equal(a.order.id, b.order.id);
  const page = await s.listOrders(1, 2);
  assert.ok(page.total >= 1);
  assert.ok(page.items.length <= 2);
  assert.equal(await s.setOrderStatus(a.order.id, "confirmado"), true);
  assert.equal(await s.setOrderStatus(randomUUID(), "confirmado"), false);
  const empty = await s.listOrders(9999, 50);
  assert.equal(empty.items.length, 0);
});

test("límite persistente: 3 permitidos y el 4.º no", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const ip = "test-" + randomUUID();
  const r = [];
  for (let i = 0; i < 4; i++) r.push(await s.allowSubmit(ip, 3, 60_000));
  assert.deepEqual(r, [true, true, true, false]);
});

test("evento válido se guarda; tipo inválido lo rechaza la base", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  await s.recordEvent({ campaignId: c.id, sessionId: randomUUID(), type: "play", atSecond: 3 });
  await assert.rejects(s.recordEvent({ campaignId: c.id, sessionId: randomUUID(), type: "hack" as never, atSecond: 0 }));
});
