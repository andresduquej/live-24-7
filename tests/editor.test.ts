import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  emptyDraft,
  formatComments,
  formatTime,
  parseComments,
  parseTime,
  slugify,
  validateDraft,
  type CampaignDraft,
} from "../src/lib/campaignDraft.ts";
import { createMemoryStore } from "../src/server/memoryStore.ts";
import { createSupabaseStore } from "../src/server/supabaseStore.ts";
import { NotFoundError, SlugTakenError } from "../src/server/types.ts";

test("tiempos m:ss y h:mm:ss", () => {
  assert.equal(parseTime("45"), 45);
  assert.equal(parseTime("1:05"), 65);
  assert.equal(parseTime("1:02:03"), 3723);
  assert.equal(parseTime("1:75"), null);
  assert.equal(parseTime("abc"), null);
  assert.equal(formatTime(65), "1:05");
  assert.equal(formatTime(3723), "1:02:03");
});

test("comentarios: ida y vuelta, orden y errores por línea", () => {
  const { comments, errors } = parseComments("0:30 Equipo: Toca tienda\n\n0:02 Ana: ¡Hola: bienvenidos!\nmal formato");
  assert.deepEqual(comments, [
    { t: 2, name: "Ana", text: "¡Hola: bienvenidos!" },
    { t: 30, name: "Equipo", text: "Toca tienda" },
  ]);
  assert.deepEqual(errors, ['Línea 4: usa el formato "0:12 Nombre: texto"']);
  assert.equal(formatComments(comments), "0:02 Ana: ¡Hola: bienvenidos!\n0:30 Equipo: Toca tienda");
});

test("enlace sin tildes ni espacios", () => {
  assert.equal(slugify("  Kit Bebé — Octubre 2026! "), "kit-bebe-octubre-2026");
});

function valid(): CampaignDraft {
  return {
    ...emptyDraft(),
    brand: { name: "Tienda X", whatsapp: "573001234567" },
    product: { name: "Kit", description: "", priceCop: 99900, active: true, options: { sizes: [], colors: [], tiers: [] } },
    slug: "kit-" + randomUUID().slice(0, 8),
    internalName: "Kit octubre",
    videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    status: "published",
    comments: [{ t: 2, name: "Ana", text: "Hola" }],
  };
}

test("validación: borrador válido y errores claros", () => {
  assert.deepEqual(validateDraft(valid()), {});
  const e = validateDraft({ ...valid(), slug: "A B", videoSrc: "", muxPlaybackId: "", product: { ...valid().product, priceCop: 0 } });
  assert.ok(e.slug && e.muxPlaybackId && e.productPrice);
  assert.ok(validateDraft({ ...valid(), videoSrc: "javascript:alert(1)" }).videoSrc);
  assert.ok(validateDraft({ ...valid(), videoSrc: "https://evil.test/v.m3u8" }).videoSrc);
  assert.ok(validateDraft({ ...valid(), posterUrl: "https://evil.test/p.jpg" }).posterUrl);
  assert.deepEqual(validateDraft({ ...valid(), posterUrl: "https://image.mux.com/abc/thumbnail.webp" }), {});
  assert.ok(validateDraft({ ...valid(), showForm: false, showWhatsapp: false }).showForm);
  // A-003 A3-05/A3-06: comentarios vacíos, con saltos de línea o tiempos fuera de rango
  assert.ok(validateDraft({ ...valid(), comments: [{ t: 1, name: " ", text: "x" }] }).comments);
  assert.ok(validateDraft({ ...valid(), comments: [{ t: 1, name: "A", text: "l1\nl2" }] }).comments);
  assert.ok(validateDraft({ ...valid(), comments: [{ t: 90_000, name: "A", text: "x" }] }).comments);
  assert.ok(validateDraft({ ...valid(), startSeconds: 3_000_000_000 }).startSeconds);
});

test("memoria: crear, publicar, editar y enlace repetido", async () => {
  const s = createMemoryStore();
  const d = valid();
  const id = await s.saveCampaign(d);
  const pub = await s.getPublishedCampaign(d.slug);
  assert.equal(pub?.product.priceCop, 99900);
  const loaded = (await s.getCampaignDraft(id))!;
  await s.saveCampaign({ ...loaded, product: { ...loaded.product, priceCop: 120000 } });
  assert.equal((await s.getPublishedCampaign(d.slug))?.product.priceCop, 120000);
  await assert.rejects(s.saveCampaign({ ...valid(), slug: d.slug }), SlugTakenError);
});

const url = process.env.TEST_REST_URL;
const opts = { skip: !url && "TEST_REST_URL no definido" };

test("BD: guardado atómico, edición, comentarios reemplazados y enlace repetido", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const d = valid();
  const id = await s.saveCampaign(d);
  const loaded = (await s.getCampaignDraft(id))!;
  assert.equal(loaded.slug, d.slug);
  assert.equal(loaded.brand.name, "Tienda X");
  assert.deepEqual(loaded.comments, d.comments);
  // Editar: nuevo precio y comentarios distintos
  await s.saveCampaign({ ...loaded, product: { ...loaded.product, priceCop: 150000 }, comments: [{ t: 5, name: "B", text: "Otro" }] });
  const again = (await s.getCampaignDraft(id))!;
  assert.equal(again.product.priceCop, 150000);
  assert.deepEqual(again.comments, [{ t: 5, name: "B", text: "Otro" }]);
  assert.equal((await s.getPublishedCampaign(d.slug))?.product.priceCop, 150000);
  // Enlace repetido
  await assert.rejects(s.saveCampaign({ ...valid(), slug: d.slug }), SlugTakenError);
  // Atomicidad: un comentario inválido para la BD no deja la campaña a medias
  const bad = { ...valid(), comments: [{ t: 1, name: "x".repeat(41), text: "y" }] };
  await assert.rejects(s.saveCampaign(bad));
  assert.equal((await s.listCampaigns()).some((c) => c.slug === bad.slug), false);
  // A3-08: no se puede cambiar la marca de una campaña existente
  const other = await s.getCampaignDraft(await s.saveCampaign(valid()));
  await assert.rejects(s.saveCampaign({ ...again, brand: other!.brand }));
  // A3-06: campaña inexistente → NotFoundError
  await assert.rejects(s.saveCampaign({ ...again, id: randomUUID() }), NotFoundError);
  // El listado la incluye
  assert.ok((await s.listCampaigns()).some((c) => c.id === id));
});

test("control C1 (U+0085) se rechaza igual que en Postgres (A-004)", () => {
  assert.ok(validateDraft({ ...valid(), comments: [{ t: 1, name: "A", text: "x\u0085y" }] }).comments);
});


test("YouTube: ID desde cualquier enlace y validación de fuente única (D-32)", async () => {
  const { parseYouTubeId } = await import("../src/lib/campaignDraft.ts");
  for (const u of ["EHZFnid4wC4", "https://youtu.be/EHZFnid4wC4", "https://youtu.be/EHZFnid4wC4?si=x",
    "https://www.youtube.com/watch?v=EHZFnid4wC4&t=3", "https://m.youtube.com/shorts/EHZFnid4wC4", "https://www.youtube.com/live/EHZFnid4wC4"])
    assert.equal(parseYouTubeId(u), "EHZFnid4wC4", u);
  assert.equal(parseYouTubeId("https://evil.test/watch?v=EHZFnid4wC4"), "https://evil.test/watch?v=EHZFnid4wC4");
  const yt = { ...valid(), videoSrc: "", youtubeId: "EHZFnid4wC4" };
  assert.deepEqual(validateDraft(yt), {});
  assert.ok(validateDraft({ ...yt, videoSrc: "https://test-streams.mux.dev/x.m3u8" }).youtubeId); // dos fuentes
  assert.ok(validateDraft({ ...yt, youtubeId: "corto" }).youtubeId);
});

test("BD: campaña con YouTube se guarda y se publica con su ID", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const d = { ...valid(), videoSrc: "", youtubeId: "M7lc1UVf-VE" };
  const id = await s.saveCampaign(d);
  assert.equal((await s.getCampaignDraft(id))?.youtubeId, "M7lc1UVf-VE");
  assert.equal((await s.getPublishedCampaign(d.slug))?.video.youtubeId, "M7lc1UVf-VE");
});

test("limpieza de datos de prueba del editor (A-006 A6-11)", opts, async () => {
  const { execFileSync } = await import("node:child_process");
  execFileSync("docker", ["exec", "-i", (process.env.TEST_PG_CONTAINER ?? "live247-pg"), "psql", "-U", "postgres", "-q", "-v", "ON_ERROR_STOP=1"], {
    input: `delete from campaigns c using brands b where b.id = c.brand_id and b.name = 'Tienda X'
              and not exists (select 1 from orders o where o.campaign_id = c.id);
            delete from products p using brands b where b.id = p.brand_id and b.name = 'Tienda X'
              and not exists (select 1 from campaigns c where c.product_id = p.id);
            delete from brands b where b.name = 'Tienda X' and not exists (select 1 from campaigns c where c.brand_id = b.id);`,
  });
});
