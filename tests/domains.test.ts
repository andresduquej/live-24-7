// Dominio propio del live por marca (D-59) y correcciones de A-014.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  advanceDomain, clearDomainCache, dnsInstructions, dnsVerified, domainView, hostOf, httpsReady, isMainHost,
  normalizeDomain, privateAddress, resolveHost, sweepDomains, txtValue, FAIL_HOURS, PENDING_DAYS,
} from "../src/server/domains.ts";
import { createSupabaseStore } from "../src/server/supabaseStore.ts";
import { createMemoryStore } from "../src/server/memoryStore.ts";

const url = process.env.TEST_REST_URL;
const opts = { skip: !url && "TEST_REST_URL no definido" };
const TOK = "0123456789abcdef0123456789abcdef";
const txtOk = async () => [[txtValue(TOK)]];
const txtNo = async () => [] as string[][];
const pub = async () => [{ address: "93.184.216.34" }];
const eco = (host: string) => async () => new Response(JSON.stringify({ app: "live247", host }), { status: 200 });

test("normaliza dominios (también IDN) y rechaza los que no sirven", () => {
  assert.equal(normalizeDomain("https://Live.RopaDemo.co/v/x?y=1", "live.andresduquelabs.com"), "live.ropademo.co");
  assert.equal(normalizeDomain("live.ropademo.co:443", ""), "live.ropademo.co");
  assert.equal(normalizeDomain("live.ropademo.co.", ""), "live.ropademo.co");
  assert.equal(normalizeDomain("live.niñería.co", ""), "live.xn--niera-2saz.co"); // A14-11
  assert.equal(normalizeDomain("tienda.xn--p1ai", ""), "tienda.xn--p1ai");
  for (const bad of ["", "localhost", "10.0.0.1", "ropa", "-x.co", "a..co", "x.local", "live.andresduquelabs.com", "otra.live.andresduquelabs.com", "a".repeat(300)])
    assert.equal(normalizeDomain(bad, "live.andresduquelabs.com"), null, bad);
});

test("instrucciones DNS y verificación por TXT (también partido en trozos)", async () => {
  const dns = dnsInstructions("live.ropademo.co", TOK, { LIVE_DNS_TARGET: "cname.vercel-dns.com" });
  assert.deepEqual(dns.map((r) => r.tipo), ["CNAME", "TXT"]);
  assert.equal(dns[0].valor, "cname.vercel-dns.com");
  assert.equal(dns[1].nombre, "_live247.live.ropademo.co");
  const v = txtValue(TOK);
  assert.equal(await dnsVerified("live.ropademo.co", TOK, async () => [["otra cosa"], [v.slice(0, 10), v.slice(10)]]), true);
  assert.equal(await dnsVerified("live.ropademo.co", TOK, async () => [["live247-verificacion=ffff"]]), false);
  assert.equal(await dnsVerified("live.ropademo.co", TOK, async () => { throw new Error("NXDOMAIN"); }), false);
});

test("A14-02/07: dominio principal solo por configuración; el resto no es «principal»", () => {
  const env = { APP_ORIGIN: "https://live.andresduquelabs.com", LIVE_EXTRA_HOSTS: "live247.vercel.app", NODE_ENV: "production" };
  assert.equal(isMainHost("LIVE.andresduquelabs.com:443", env), true);
  assert.equal(isMainHost("live247.vercel.app", env), true);
  for (const h of ["otro.example", "pendiente.marca.invalid", "localhost", "127.0.0.1:3000", "", null]) assert.equal(isMainHost(h, env), false, String(h));
  assert.equal(isMainHost("localhost:3000", { ...env, NODE_ENV: "development" }), true);
  assert.equal(hostOf("Live.Marca.co.:8443, otro"), "live.marca.co");
});

test("A14-03: la comprobación https exige respuesta de Live con su host y no sondea redes privadas", async () => {
  assert.equal(await httpsReady("live.marca.co", { lookup: pub, fetch: eco("live.marca.co") }), true);
  assert.equal(await httpsReady("live.marca.co", { lookup: pub, fetch: eco("otro.co") }), false);
  assert.equal(await httpsReady("live.marca.co", { lookup: pub, fetch: async () => new Response("", { status: 301 }) }), false);
  assert.equal(await httpsReady("live.marca.co", { lookup: pub, fetch: async () => { throw new Error("certificado"); } }), false);
  let called = false;
  const spy = async () => ((called = true), new Response("{}"));
  assert.equal(await httpsReady("live.marca.co", { lookup: async () => [{ address: "127.0.0.1" }], fetch: spy }), false);
  assert.equal(called, false);
  for (const ip of ["10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.66.75.77", "::1", "fd00::1"]) assert.equal(privateAddress(ip), true, ip);
  assert.equal(privateAddress("93.184.216.34"), false);
  // A15: reservadas, documentación y túneles hacia IPv4
  for (const ip of ["198.18.0.1", "192.0.0.1", "192.0.2.1", "203.0.113.5", "64:ff9b::7f00:1", "2002:7f00:1::1", "::7f00:1", "fec0::1", "2001:db8::1", "::ffff:8.8.8.8"]) assert.equal(privateAddress(ip), true, ip);
  assert.equal(privateAddress("2606:4700::1111"), false);
});

test("fases: pendiente_dns → pendiente_https → activo; solo el activo se sirve; caduca y se desactiva (memoria)", async () => {
  const s = createMemoryStore();
  const A = "marca-a", B = "marca-b", dom = "live.marca.co";
  const t0 = Date.now();
  // A14-01: registrar primero no aparta el dominio; el que lo verifica se lo queda
  assert.equal(await s.setBrandDomain(A, dom, TOK), true);
  assert.equal(await s.setBrandDomain(B, dom, TOK), true);
  let b = await advanceDomain(s, B, (await s.brandDomain(B))!, { resolve: txtOk, lookup: pub, fetch: eco("nada") });
  assert.equal(domainView(b).estado, "pendiente_https");
  assert.equal(domainView(b).url, null);
  clearDomainCache();
  assert.deepEqual(await resolveHost(s, dom), { kind: "unknown" }); // verificado pero sin https: no se sirve
  const a = await advanceDomain(s, A, (await s.brandDomain(A))!, { resolve: txtOk });
  assert.equal(domainView(a).estado, "dominio_en_uso");
  assert.equal(await s.setBrandDomain(A, dom, TOK), false);
  b = await advanceDomain(s, B, b, { resolve: txtOk, lookup: pub, fetch: eco(dom) });
  assert.equal(domainView(b).estado, "activo");
  assert.deepEqual(await resolveHost(s, dom.toUpperCase() + ":443"), { kind: "brand", brandId: B }); // caché limpiada al activar
  // Pendiente de más de 7 días: caducado, sin consultar el DNS
  await s.setBrandDomain(A, "otro.marca.co", TOK);
  const viejo = { ...(await s.brandDomain(A))!, setAt: new Date(t0 - (PENDING_DAYS + 1) * 86_400_000).toISOString() };
  assert.equal(domainView(await advanceDomain(s, A, viejo, { resolve: async () => { throw new Error("no debía consultar"); } })).estado, "caducado");
  // Re-verificación: sin TXT queda alerta; a las 24 h se desactiva
  b = await advanceDomain(s, B, b, { resolve: txtNo, now: t0 });
  assert.ok(domainView(b).alerta);
  assert.equal(domainView(b).estado, "activo");
  b = await advanceDomain(s, B, b, { resolve: txtNo, now: t0 + (FAIL_HOURS + 1) * 3600_000 });
  assert.equal(domainView(b).estado, "pendiente_dns");
  assert.deepEqual(await resolveHost(s, dom), { kind: "unknown" });
  assert.equal(await sweepDomains(s, { resolve: txtNo }), 2); // el barrido revisa ambos pendientes vigentes
});

test("A14-05: hosts inventados no generan consultas a la base", async () => {
  const s = createMemoryStore();
  let calls = 0;
  const orig = s.activeDomains.bind(s);
  s.activeDomains = async () => (calls++, orig());
  clearDomainCache();
  for (let i = 0; i < 2000; i++) await resolveHost(s, `x${i}.inventado.example`);
  assert.equal(calls, 1);
});

test("A14-02: si la base falla sin mapa previo, no se trata como dominio principal", async () => {
  const s = createMemoryStore();
  s.activeDomains = async () => { throw new Error("base caída"); };
  clearDomainCache();
  await assert.rejects(resolveHost(s, "live.marca.co"));
});

test("supabase: fases, unicidad solo entre verificados y activos servidos", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const other = (await fetch(`${url}/brands?select=id&id=neq.${c.brandId}&limit=1`).then((r) => r.json()))[0] as { id: string } | undefined;
  const dom = `t${randomUUID().slice(0, 8)}.ejemplo.co`;
  try {
    assert.equal(await s.setBrandDomain(c.brandId, dom, TOK), true);
    if (other) assert.equal(await s.setBrandDomain(other.id, dom, TOK), true); // pendiente en dos marcas: permitido
    const d = await advanceDomain(s, c.brandId, (await s.brandDomain(c.brandId))!, { resolve: txtOk, lookup: pub, fetch: eco(dom) });
    assert.equal(domainView(d).estado, "activo");
    assert.ok((await s.activeDomains()).some((x) => x.domain === dom && x.brandId === c.brandId));
    clearDomainCache();
    assert.deepEqual(await resolveHost(s, dom), { kind: "brand", brandId: c.brandId });
    if (other) {
      assert.equal(await s.patchDomain(other.id, dom, { verifiedAt: new Date().toISOString() }), false); // índice único
      assert.equal(await s.setBrandDomain(other.id, dom, TOK), false);
    }
    assert.ok((await s.domainsToCheck(PENDING_DAYS)).some((x) => x.domain === dom));
    await s.setBrandDomain(c.brandId, "x" + dom, TOK);
    const nd = (await s.brandDomain(c.brandId))!;
    assert.equal(nd.verifiedAt, null);
    assert.equal(nd.activeAt, null);
  } finally {
    await s.setBrandDomain(c.brandId, null, null);
    if (other) await s.setBrandDomain(other.id, null, null);
    clearDomainCache();
  }
});

test("A15-03: IPv6 se normaliza antes de comparar (Teredo expandido, protocolos IETF, documentación)", () => {
  const blocked = [
    "2001:0000:4136:e378:8000:63bf:3fff:fdd2", // Teredo en forma expandida
    "2001:00:4136:e378:8000:63bf:3fff:fdd2", "2001:0:0:0:0:0:0:1", "2001::", "2001:0000::1",
    "2001:2::1", "2001:10::1", "2001:20::1", "2001:1ff:ffff::1", // 2001::/23 (protocolos IETF: benchmarking, ORCHID…)
    "2001:0DB8::1", "2001:db8:0:0:0:0:0:1", // documentación
    "3fff::1", "3fff:0fff::1", // documentación (RFC 9637)
    "2002:0a00:0001::1", // 6to4 hacia 10.0.0.1
    "0:0:0:0:0:ffff:7f00:1", "::ffff:127.0.0.1", "::ffff:7f00:1", "fe80::1%eth0", "FE80::1",
    "2001:4860:4860::8888::1", "2001:4860:4860:0:0:0:0:8888:1", "gggg::1", ":::1", "", "1::2::3", "2001:4860:1.2.3.4::1",
  ];
  for (const ip of blocked) assert.equal(privateAddress(ip), true, ip);
  for (const ip of ["2001:4860:4860::8888", "2001:200::1", "2606:4700:4700::1111", "2a00:1450:4001:0830:0000:0000:0000:200e", "3fff:1000::1"])
    assert.equal(privateAddress(ip), false, ip);
});

test("A15: la resolución de la conexión rechaza direcciones no públicas (sin hueco entre comprobar y conectar)", async () => {
  const { safeLookup } = await import("../src/server/domains.ts");
  const err = await new Promise<NodeJS.ErrnoException | null>((res) => safeLookup("localhost", {}, (e) => res(e)));
  assert.equal(err?.code, "EPRIVATE");
});
