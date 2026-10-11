import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { WatchMeter } from "../src/lib/watchMeter.ts";
import { createMemoryStore } from "../src/server/memoryStore.ts";
import { createSupabaseStore } from "../src/server/supabaseStore.ts";
import { emptyDraft } from "../src/lib/campaignDraft.ts";

test("WatchMeter: cuenta solo lo visto; saltos no suman; flush envía el resto", () => {
  const sent: number[] = [];
  const m = new WatchMeter((s) => sent.push(s), 30);
  for (let t = 0; t <= 65; t += 0.25) m.tick(t); // 65 s vistos
  assert.deepEqual(sent, [30, 30]);
  m.tick(600); // salto hacia adelante: no suma
  m.tick(600.5);
  m.reset(); // pausa
  m.tick(10); // retroceso tras pausa: no suma
  m.flush();
  assert.deepEqual(sent, [30, 30, 5]); // 5 s de resto + 0,5 s → 5
  m.flush();
  assert.equal(sent.length, 3); // nada que enviar
});

async function seedEvents(s: ReturnType<typeof createMemoryStore> | ReturnType<typeof createSupabaseStore>, campaignId: string) {
  const a = randomUUID(), b = randomUUID(), c = randomUUID();
  const ev = (sessionId: string, type: string, atSecond: number | null = null) =>
    s.recordEvent({ campaignId, sessionId, type: type as never, atSecond });
  for (const x of [a, b, c]) await ev(x, "view");
  await ev(a, "view"); // misma sesión dos veces: cuenta 1
  for (const x of [a, b]) await ev(x, "play", 0);
  await ev(a, "watch", 30);
  await ev(a, "watch", 30);
  await ev(b, "watch", 30);
  await ev(a, "ended", 1200);
  await ev(a, "store_click", 1200);
  await ev(a, "wa_click");
}

function expectFunnel(m: { visitas: number; reproducciones: number; minutos: number; finalizaron: number; clicTienda: number; clicWhatsapp: number; formularios: number }) {
  assert.equal(m.visitas, 3);
  assert.equal(m.reproducciones, 2);
  assert.equal(m.minutos, 1.5);
  assert.equal(m.finalizaron, 1);
  assert.equal(m.clicTienda, 1);
  assert.equal(m.clicWhatsapp, 1);
  assert.equal(m.formularios, 0);
}

test("métricas en memoria: embudo por sesiones únicas", async () => {
  const s = createMemoryStore();
  const [demo] = await s.listCampaigns();
  await seedEvents(s, demo.id);
  const [m] = await s.campaignMetrics(new Date(Date.now() - 86_400_000));
  expectFunnel(m);
  assert.equal((await s.campaignMetrics(new Date(Date.now() + 60_000)))[0].visitas, 0); // fuera de rango
});

const url = process.env.TEST_REST_URL;
const opts = { skip: !url && "TEST_REST_URL no definido" };

test("métricas en BD: embudo, minutos y pedidos; 'watch' fuera de 1–60 lo rechaza la BD", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const id = await s.saveCampaign({
    ...emptyDraft(),
    brand: { name: "Métricas", whatsapp: "573001234567" },
    product: { name: "Producto métricas", description: "", priceCop: 1000, active: true, options: { sizes: [], colors: [], tiers: [] } },
    slug: "met-" + randomUUID().slice(0, 8),
    internalName: "Métricas prueba",
    videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    status: "published",
    comments: [],
  });
  await seedEvents(s, id);
  const m = (await s.campaignMetrics(new Date(Date.now() - 86_400_000))).find((x) => x.campaignId === id)!;
  expectFunnel(m);
  assert.equal(m.pedidos, 0);
  await assert.rejects(s.recordEvent({ campaignId: id, sessionId: randomUUID(), type: "watch", atSecond: 500 }));
  // A-005 M-01: 20 × 60 s enviados en milisegundos → como mucho 60 s (tiempo real + 60 s)
  const bot = randomUUID();
  await s.recordEvent({ campaignId: id, sessionId: bot, type: "view", atSecond: null });
  await s.recordEvent({ campaignId: id, sessionId: bot, type: "play", atSecond: 0 });
  for (let i = 0; i < 20; i++) await s.recordEvent({ campaignId: id, sessionId: bot, type: "watch", atSecond: 60 });
  // Sin 'play' no cuenta minutos
  const noPlay = randomUUID();
  await s.recordEvent({ campaignId: id, sessionId: noPlay, type: "view", atSecond: null });
  // A-006 A6-04: clic de una sesión que nunca abrió esta campaña → no cuenta
  await s.recordEvent({ campaignId: id, sessionId: randomUUID(), type: "wa_click", atSecond: null });
  for (let i = 0; i < 5; i++) await s.recordEvent({ campaignId: id, sessionId: noPlay, type: "watch", atSecond: 60 });
  const m2 = (await s.campaignMetrics(new Date(Date.now() - 86_400_000))).find((x) => x.campaignId === id)!;
  assert.equal(m2.minutos, 2.5); // 1,5 + 1 (tope del bot)
  assert.equal(m2.clicWhatsapp, 1);
  assert.equal(m2.visitas, 5);
  // Limpieza (A-005 M-08)
  const { execFileSync } = await import("node:child_process");
  execFileSync("docker", ["exec", "-i", (process.env.TEST_PG_CONTAINER ?? "live247-pg"), "psql", "-U", "postgres", "-q", "-v", "ON_ERROR_STOP=1"], {
    input: `delete from campaigns where id = '${id}'; delete from products p where not exists (select 1 from campaigns c where c.product_id = p.id) and name = 'Producto métricas'; delete from brands b where name = 'Métricas' and not exists (select 1 from campaigns c where c.brand_id = b.id);`,
  });
});
