// Regresión de la auditoría A-021 (supresiones en carrera, migración con filas viejas).
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const { emptyDraft } = await import(`../src/lib/campaignDraft.ts`);
const { defaultExperience } = await import(`../src/lib/experience.ts`);
const { createSupabaseStore } = await import(`../src/server/supabaseStore.ts`);
const { createMemoryStore } = await import(`../src/server/memoryStore.ts`);
const { processOutbox } = await import(`../src/server/storeSync.ts`);
const { tiendaConfig, getPolicy, daneCode } = await import(`../src/server/tienda.ts`);
const { startSim } = await import(`../scripts/tienda-sim.ts`);

const url = process.env.TEST_REST_URL!;
const opts = { skip: !url && "TEST_REST_URL no definido" };
const sql = (q: string) =>
  execFileSync("docker", ["exec", "-i", process.env.TEST_PG_CONTAINER ?? "live247-pg", "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1"], { input: q }).toString().trim();
const SKUS = { "S|Negro": "CAM-TF-S-NEG" };
const code = () => "LV-" + randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
const phone = () => "31" + String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
const consent = { text: "Autorizo el tratamiento de mis datos personales.", version: "0123456789ab", at: new Date().toISOString() };

/** Marca integrada con la tienda simulada y un helper para crear pedidos «pendiente_envio» (base de pruebas). */
async function setup() {
  const s = createSupabaseStore({ restUrl: url, key: "local" });
  const sim = await startSim({ port: 0 });
  const id = await s.saveCampaign({
    ...emptyDraft(), brand: { name: "A18 " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: ["S"], colors: ["Negro"], tiers: [], sizeExtra: {}, skus: SKUS } },
    slug: "a18-" + randomUUID().slice(0, 8), internalName: "A18", videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    status: "published", comments: [], experience: defaultExperience(),
  });
  const d = (await s.getCampaignDraft(id))!;
  const key = "q" + randomUUID().replace(/-/g, "").slice(0, 10);
  sql(`update brands set store_key = '${key}' where id = '${d.brand.id}';`);
  const env = { TIENDA_URL: sim.url, [`TIENDA_TOKEN_${key.toUpperCase()}`]: "tok-sim" };
  const c = (await s.getPublishedCampaign(d.slug))!;
  const policy = (await getPolicy(tiendaConfig(key, env)!, { force: true }))!;
  async function order(over: Record<string, unknown> = {}) {
    const { order: o } = await s.createOrder({
      requestId: randomUUID(), code: code(), campaignId: c.id, brandId: c.brandId,
      priceCop: 23000, producto: "Camiseta", nombres: "Titular Real", telefono: phone(), departamento: "Antioquia",
      municipio: "Medellín", direccion: "Calle Real 1-2", complemento: "", correo: "", quantity: 1, items: [{ size: "S", color: "Negro" }],
      discountCop: 0, extrasCop: 0, totalCop: 23000,
      consent: { ...consent, text: policy.texto }, consentStoreVersion: policy.version,
      // Envío diferido: así el ciclo de OTROS archivos de prueba (que corren a la vez) no toma estos pedidos (L-15).
      daneCode: daneCode("Antioquia", "Medellín"), storeState: "pendiente_envio", storeSendAfter: new Date(Date.now() + 86_400_000).toISOString(), ...over,
    });
    return o;
  }
  /** Toma el envío de ESTE pedido como lo haría un ciclo (sin tocar los de otras pruebas). */
  const claim = (orderId: string, owner: string) =>
    sql(`with u as (update store_outbox set locked_by = '${owner}', locked_until = now() + interval '2 minutes' where order_id = '${orderId}' and done_at is null returning order_id) select order_id from u;`);
  return { s, sim, env, c, order, claim, brandId: c.brandId };
}


/** Marca integrada en memoria y un creador de pedidos «pendiente_envio». */
async function memSetup(tag: string) {
  const m = createMemoryStore();
  const slug = tag + "-" + randomUUID().slice(0, 8);
  await m.saveCampaign({
    ...emptyDraft(), brand: { name: tag.toUpperCase() + " " + randomUUID().slice(0, 4), whatsapp: "573001234567" },
    product: { name: "Camiseta", description: "", priceCop: 23000, active: true, options: { sizes: [], colors: [], tiers: [], sizeExtra: {}, skus: {} } },
    slug, internalName: tag, videoSrc: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", status: "published", comments: [], experience: defaultExperience(),
  });
  const c = (await m.getPublishedCampaign(slug))!;
  m.setBrandStoreKey(c.brandId, tag.replace(/[^a-z0-9_]/g, ""));
  const mk = async (over: Record<string, unknown> = {}) => (await m.createOrder({
    requestId: randomUUID(), code: code(), campaignId: c.id, brandId: c.brandId, priceCop: 23000, producto: "Camiseta", nombres: "Titular",
    telefono: phone(), departamento: "Antioquia", municipio: "Medellín", direccion: "Calle 1", complemento: "", correo: "", quantity: 1, items: [],
    discountCop: 0, extrasCop: 0, totalCop: 23000, consent, storeState: "pendiente_envio", storeSendAfter: null, ...over,
  })).order;
  return { m, c, mk };
}
const sig = () => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");


// Solo en la base AISLADA de pruebas: esta prueba cambia una función por unos segundos.
const isolated = process.env.TEST_PG_CONTAINER === "live247t-pg" && Boolean(url);
const optsIso = { skip: !isolated && "solo con TEST_PG_CONTAINER=live247t-pg" };
const sqlAsync = (q: string) =>
  new Promise<string>((resolve, reject) => {
    const child = execFile("docker", ["exec", "-i", "live247t-pg", "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1"], (err, out) => (err ? reject(err) : resolve(String(out).trim())));
    child.stdin!.end(q);
  });
// Costura de prueba: suppress_subject espera 3 s antes de suprimir (así el pedido «hermano» entra justo en medio).
const RESTORE = `do $$ begin
  if exists (select 1 from pg_proc where proname = 'suppress_subject_a21') then
    drop function if exists suppress_subject_affected(uuid, text, text);
    alter function suppress_subject_a21(uuid, text, text) rename to suppress_subject_affected;
  end if;
end $$;`;
const SLOW = `alter function suppress_subject_affected(uuid, text, text) rename to suppress_subject_a21;
create function suppress_subject_affected(p_brand uuid, p_order_code text, p_phone text) returns jsonb language plpgsql set search_path = public as $f$
begin perform pg_sleep(3); return suppress_subject_a21(p_brand, p_order_code, p_phone); end $f$;`;

test("A22-07: la limpieza no actúa con una URL REST que no sea la base aislada", async () => {
  const out = execFileSync("bash", ["scripts/limpiar-base-pruebas.sh"], { env: { ...process.env, TEST_PG_CONTAINER: "live247t-pg", TEST_REST_URL: "https://supabase.example/rest" } }).toString();
  assert.match(out, /no se toca nada/);
});

test("A21-01: un pedido del mismo titular que entra mientras se suprime también se suprime Y se le reenvía a la tienda (pedida por la tienda o a Live)", optsIso, async () => {
  const t = await setup();
  sql(`begin; ${RESTORE} ${SLOW} commit;`);
  try {
    for (const via of ["tienda", "live"] as const) {
      const p = phone();
      const a = await t.order({ telefono: p });
      const codeB = code();
      const call = via === "tienda"
        ? `select suppress_signed('${sig()}', 600, '${t.brandId}', '${a.code}', null);`
        : `select suppress_direct('${t.brandId}', '${a.code}', null);`;
      const running = sqlAsync(`${call} select extract(epoch from clock_timestamp());`);
      await new Promise((r) => setTimeout(r, 700));
      // B entra por otra sesión mientras la supresión espera (directo en la base: la carrera no depende del HTTP).
      const bAt = Number((await sqlAsync(`insert into orders (code, campaign_id, brand_id, product_name, price_cop, nombres, telefono, departamento, municipio, direccion, request_id, consent_text, consent_version, consent_at, store_state, store_send_after)
        values ('${codeB}', '${t.c.id}', '${t.brandId}', 'Camiseta', 23000, 'Titular B', '${p}', 'Antioquia', 'Medellín', 'Calle 2', gen_random_uuid(), 'Autorizo el tratamiento de mis datos personales.', '0123456789ab', now(), 'pendiente_envio', now() + interval '1 day');
        select extract(epoch from clock_timestamp());`)).split("\n").pop());
      const endAt = Number((await running).split("\n").pop());
      // Precondición de la carrera: B quedó guardado al menos 1 s antes de que terminara la supresión.
      assert.ok(endAt - bAt > 1, `${via}: B no entró durante la supresión (${(endAt - bAt).toFixed(2)} s)`);
      assert.equal(sql(`select (suppressed_at is not null)::text from orders where code = '${codeB}'`), "true", via + ": B se suprimió");
      assert.equal(sql(`select count(*) from store_suppressions where brand_id = '${t.brandId}' and pedido_live = '${codeB}' and state = 'pendiente'`), "1", via + ": B se reenvía");
    }
  } finally {
    sql(`begin; ${RESTORE} commit;`);
    await t.sim.close();
  }
});

test("A21-02: si hay pedidos viejos con código fuera de formato, la migración 23 se detiene y lo dice (no deja una restricción a medias)", optsIso, async () => {
  const mig = readFileSync(new URL("../supabase/migrations/20261012000023_a020.sql", import.meta.url), "utf8");
  const legacy = `insert into orders (code, campaign_id, brand_id, product_name, price_cop, nombres, telefono, departamento, municipio, direccion, request_id, consent_text, consent_version, consent_at)
    select 'LV-viejo1', c.id, c.brand_id, 'x', 1000, 'Ana Real', '3001234567', 'Valle del Cauca', 'Cali', 'Calle 1', gen_random_uuid(), 'Autorizo el tratamiento de mis datos', '0123456789ab', now() from campaigns c limit 1;`;
  assert.throws(() => sql(`begin;\nalter table orders drop constraint if exists orders_code_canonico;\n${legacy}\n${mig}\nrollback;`), /fuera de formato/);
  assert.equal(sql(`select convalidated::text from pg_constraint where conname = 'orders_code_canonico'`), "true"); // nada quedó cambiado
});

test("A22-01: dos supresiones en la misma transacción solo reenvían los hermanos de su propia llamada", optsIso, async () => {
  const t = await setup();
  try {
    const p1 = phone(), p2 = phone();
    const insert = async (p: string) => {
      const c = code();
      await sqlAsync(`insert into orders (code, campaign_id, brand_id, product_name, price_cop, nombres, telefono, departamento, municipio, direccion, request_id, consent_text, consent_version, consent_at, store_state, store_send_after)
        values ('${c}', '${t.c.id}', '${t.brandId}', 'Camiseta', 23000, 'Titular A', '${p}', 'Antioquia', 'Medellín', 'Calle 2', gen_random_uuid(), 'Autorizo el tratamiento de mis datos personales.', '0123456789ab', now(), 'pendiente_envio', now() + interval '1 day');`);
      return c;
    };
    const a1 = { code: await insert(p1) }, a2 = { code: await insert(p1) };
    const b1 = { code: await insert(p2) }, b2 = { code: await insert(p2) };
    sql(`begin;
      select suppress_direct('${t.brandId}', '${a1.code}', null);
      update store_suppressions set state = 'fallido', last_error = 'simulado' where pedido_live = '${a1.code}';
      select suppress_direct('${t.brandId}', '${b1.code}', null);
      commit;`);
    assert.equal(sql(`select count(*) from store_suppressions where pedido_live = '${a1.code}' and state = 'pendiente'`), "0", "A no se reabre");
    assert.equal(sql(`select count(*) from store_suppressions where pedido_live = '${a2.code}' and state = 'pendiente'`), "1", "se reenvía el hermano de A");
    assert.equal(sql(`select count(*) from store_suppressions where pedido_live = '${b1.code}' and state = 'pendiente'`), "1", "se encola el aviso del pedido pedido");
    assert.equal(sql(`select count(*) from store_suppressions where pedido_live = '${b2.code}' and state = 'pendiente'`), "1", "se reenvía el hermano de B");
  } finally { await t.sim.close(); }
});

test("A21-07: si la tienda pide por WhatsApp, Live suprime a ese titular y no le devuelve avisos por pedido (ella ya conoce al titular)", opts, async () => {
  const t = await setup();
  try {
    const p = phone();
    const a = await t.order({ telefono: p }), b = await t.order({ telefono: p });
    assert.notEqual(await t.s.suppressSigned(sig(), 600, t.brandId, null, "57" + p), null);
    assert.equal(sql(`select count(*) from orders where id in ('${a.id}', '${b.id}') and suppressed_at is not null`), "2");
    assert.equal(sql(`select count(*) from store_suppressions where brand_id = '${t.brandId}' and pedido_live in ('${a.code}', '${b.code}')`), "0");
  } finally {
    await t.sim.close();
  }
});
