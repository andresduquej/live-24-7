// Acceso desde la tienda al editor de Live (A8): formato de la tienda (RESPUESTA-5 §6) y confirmación (A15-02).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { checkSsoForm, createPending, readPending, revokePrevious, ssoPage, ssoSignature, SSO_MAX_SECONDS, SSO_PENDING_SECONDS } from "../src/server/sso.ts";
import { createSession, sessionHash, sessionRole } from "../src/server/auth.ts";
import { createMemoryStore } from "../src/server/memoryStore.ts";

const KEY = "k".repeat(40);
const env = { TIENDA_SSO_ROPADEMO: KEY };
const NOW = 1_760_000_000_000;
const form = (o: Record<string, string>) => new URLSearchParams(o);
function signed(over: Record<string, string> = {}, secret = KEY) {
  const f: Record<string, string> = { v: "1", aud: "live", marca: "ropademo", sub: "tienda:7", rol: "editor", exp: String(NOW / 1000 + 100), nonce: "AbCdEfGhIjKlMnOpQrStUv", ...over };
  f.firma = createHmac("sha256", secret).update(`v${f.v}|${f.aud}|${f.marca}|${f.sub}|${f.rol}|${f.exp}|${f.nonce}`).digest("hex");
  return f;
}

test("R5 §6: firma = HMAC-SHA256 hex de «v1|live|<marca>|<sub>|editor|<exp>|<nonce>» (vector calculado aparte)", () => {
  assert.equal(ssoSignature(KEY, "ropademo", "tienda:7", "1760000000", "A".repeat(22)), "1e7c4a128d6028c7c9b2219dbda580510d9918dffd7ed1c523592067c21c7722");
  assert.equal(SSO_MAX_SECONDS, 125);
});

test("R5 §6: formulario válido → marca, usuario y destino; campaña opcional y fuera de la firma", () => {
  const ok = checkSsoForm(form(signed()), env, NOW);
  assert.deepEqual(ok, { marca: "ropademo", sub: "tienda:7", exp: NOW / 1000 + 100, nonce: "AbCdEfGhIjKlMnOpQrStUv", campana: null });
  const id = randomUUID();
  assert.equal((checkSsoForm(form({ ...signed(), campana: id }), env, NOW) as { campana: string }).campana, id);
  assert.equal((checkSsoForm(form({ ...signed(), campana: "../../x" }), env, NOW) as { campana: string | null }).campana, null);
});

test("R5 §6: se rechaza firma mala, vencido, más de 125 s, otra versión/audiencia/rol y marca sin secreto", () => {
  const st = (f: Record<string, string>, e: Record<string, string | undefined> = env) => (checkSsoForm(form(f), e, NOW) as { status?: number }).status;
  assert.equal(st({ ...signed(), firma: "0".repeat(64) }), 401);
  assert.equal(st(signed({}, "otro".repeat(10))), 401);
  assert.equal(st(signed({ exp: String(NOW / 1000 - 1) })), 401);
  assert.equal(st(signed({ exp: String(NOW / 1000 + 126) })), 401);
  assert.equal(st(signed({ exp: String(NOW / 1000 + 125) })), undefined);
  assert.equal(st(signed({ v: "2" })), 400);
  assert.equal(st(signed({ aud: "tienda" })), 400);
  assert.equal(st(signed({ rol: "admin" })), 400);
  assert.equal(st(signed({ sub: "7" })), 400);
  assert.equal(st(signed({ nonce: "corto" })), 400);
  assert.equal(st(signed({ marca: "Otra Marca" })), 400);
  assert.equal(st(signed({ marca: "otramarca" })), 401); // sin TIENDA_SSO_OTRAMARCA
  assert.equal(st(signed(), { TIENDA_SSO_ROPADEMO: "corto", TIENDA_SSO_OTRA: KEY }), 401); // su secreto: menos de 32 caracteres
  assert.equal(st(signed(), { TIENDA_SSO_ROPADEMO: "corto" }), 404); // ningún secreto utilizable = no configurado
  assert.equal(st(signed(), {}), 404); // Live sin ningún TIENDA_SSO_*
});

test("A15-02: la sesión pendiente es firmada, de un solo uso (jti), vence a los 5 min y no se puede alterar", () => {
  const S = "s".repeat(64);
  const b = randomUUID();
  const { token, jti } = createPending(S, { brandId: b, marca: "ropademo", sub: "tienda:7", campana: null }, NOW);
  assert.match(jti, /^[A-Za-z0-9_-]{22,}$/);
  const p = readPending(token, S, NOW + 1000)!;
  assert.deepEqual({ ...p }, { brandId: b, marca: "ropademo", sub: "tienda:7", campana: null, exp: NOW + SSO_PENDING_SECONDS * 1000, jti });
  assert.equal(SSO_PENDING_SECONDS, 300);
  assert.equal(readPending(token, S, NOW + SSO_PENDING_SECONDS * 1000 + 1), null); // vencida
  assert.equal(readPending(token, "t".repeat(64), NOW), null); // otro secreto
  const [payload, mac] = token.split(".");
  const other = Buffer.from(Buffer.from(payload, "base64url").toString().replace(b, randomUUID())).toString("base64url");
  assert.equal(readPending(`${other}.${mac}`, S, NOW), null); // otra marca sin firma
  assert.equal(readPending(undefined, S, NOW), null);
  assert.notEqual(createPending(S, { brandId: b, marca: "ropademo", sub: "tienda:7", campana: null }, NOW).jti, jti);
});

test("A16-01: la sesión anterior se revoca en la base ANTES de abrir la nueva; si la base falla, no cambia nada (falla cerrado)", async () => {
  const S = "s".repeat(64), g = "g1";
  const ok = createMemoryStore();
  const prev = createSession(S, g);
  assert.equal(await revokePrevious(ok, prev, S, g), true);
  assert.equal(await ok.isSessionHashRevoked(sessionHash(prev)), true); // en la base (todas las instancias)
  assert.equal(sessionRole(prev, S, Date.now(), g), null); // y en esta instancia
  const down = createMemoryStore();
  let calls = 0;
  down.revokeSessionHash = async () => { calls++; throw new Error("base caída"); };
  const prev2 = createSession(S, g);
  assert.equal(await revokePrevious(down, prev2, S, g), false);
  assert.equal(calls, 2); // reintenta una vez
  assert.equal(sessionRole(prev2, S, Date.now(), g), "admin"); // no se tocó: la ruta no abre la sesión nueva
  assert.equal(await revokePrevious(down, undefined, S, g), true); // sin sesión anterior: nada que revocar
  assert.equal(await revokePrevious(down, "basura", S, g), true);
});

test("R6 §2: la pantalla de confirmación usa Referrer-Policy same-origin (con no-referrer el POST saldría con Origin: null y daría 403 si faltara la cabecera global)", () => {
  assert.equal(ssoPage(200, "Confirmar", "<p>x</p>").headers.get("referrer-policy"), "same-origin");
});
