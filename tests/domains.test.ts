// Dominio propio del live por marca (D-59).
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { brandForHost, clearDomainCache, dnsInstructions, dnsVerified, normalizeDomain, txtValue } from "../src/server/domains.ts";
import { createSupabaseStore } from "../src/server/supabaseStore.ts";

const url = process.env.TEST_REST_URL;
const opts = { skip: !url && "TEST_REST_URL no definido" };

test("normaliza dominios y rechaza los que no sirven", () => {
  assert.equal(normalizeDomain("https://Live.RopaDemo.co/v/x?y=1", "live.andresduquelabs.com"), "live.ropademo.co");
  assert.equal(normalizeDomain("live.ropademo.co:443", ""), "live.ropademo.co");
  for (const bad of ["", "localhost", "10.0.0.1", "ropa", "-x.co", "a..co", "x.local", "live.andresduquelabs.com", "otra.live.andresduquelabs.com", "a".repeat(300)])
    assert.equal(normalizeDomain(bad, "live.andresduquelabs.com"), null, bad);
});

test("instrucciones DNS y verificación por TXT (también partido en trozos)", async () => {
  const t = "0123456789abcdef0123456789abcdef";
  const dns = dnsInstructions("live.ropademo.co", t, { LIVE_DNS_TARGET: "cname.vercel-dns.com" });
  assert.deepEqual(dns.map((r) => r.tipo), ["CNAME", "TXT"]);
  assert.equal(dns[0].valor, "cname.vercel-dns.com");
  assert.equal(dns[1].nombre, "_live247.live.ropademo.co");
  const v = txtValue(t);
  assert.equal(await dnsVerified("live.ropademo.co", t, async () => [["otra cosa"], [v.slice(0, 10), v.slice(10)]]), true);
  assert.equal(await dnsVerified("live.ropademo.co", t, async () => [["live247-verificacion=ffff"]]), false);
  assert.equal(await dnsVerified("live.ropademo.co", t, async () => { throw new Error("NXDOMAIN"); }), false);
});

test("solo un dominio verificado lleva a su marca; un dominio no puede ser de dos marcas", opts, async () => {
  const s = createSupabaseStore({ restUrl: url!, key: "local" });
  const c = (await s.getPublishedCampaign("demo-bebes"))!;
  const dom = `t${randomUUID().slice(0, 8)}.ejemplo.co`;
  const tok = "0123456789abcdef0123456789abcdef";
  try {
    assert.equal(await s.setBrandDomain(c.brandId, dom, tok), true);
    clearDomainCache();
    assert.equal(await brandForHost(s, dom), null); // pendiente de DNS: no se sirve
    await s.markDomainVerified(c.brandId, dom);
    clearDomainCache();
    assert.equal(await brandForHost(s, dom.toUpperCase() + ":443"), c.brandId);
    assert.equal(await s.latestPublishedSlug(c.brandId), "demo-bebes");
    // Otra marca no puede tomar el mismo dominio
    const other = (await fetch(`${url}/brands?select=id&id=neq.${c.brandId}&limit=1`).then((r) => r.json()))[0];
    if (other) assert.equal(await s.setBrandDomain(other.id, dom, tok), false);
    // Cambiarlo lo deja sin verificar
    await s.setBrandDomain(c.brandId, "x" + dom, tok);
    assert.equal((await s.brandDomain(c.brandId))?.verifiedAt, null);
  } finally {
    await s.setBrandDomain(c.brandId, null, null);
    clearDomainCache();
  }
});
