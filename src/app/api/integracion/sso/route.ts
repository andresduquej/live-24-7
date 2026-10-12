// «Configurar en Live ↗» sin contraseña (RESPUESTA-4 A8, decisión 3 de Andrés). La tienda envía un formulario POST
// (que se envía solo) con marca, exp, nonce y firma; Live abre una sesión de EDITOR limitada a esa marca (2 h) que
// solo ve y edita sus campañas. Pedidos, chat, contactos y métricas siguen siendo solo del operador.
//   firma = HMAC-SHA256 hex de «sso.<marca>.<exp>.<nonce>» con LIVE_SSO_SECRETO (distinto del token de pedidos y del
//   HMAC de supresión). exp = segundos Unix, a lo sumo 2 min en el futuro. nonce = 32–64 hex, de un solo uso.
import { createHash, timingSafeEqual } from "node:crypto";
import { adminConfig, createSession, EDITOR_SECONDS, isHttps, SESSION_COOKIE } from "@/server/auth";
import { isMainHost } from "@/server/domains";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { SSO_MAX_SECONDS, ssoSignature } from "@/server/sso";


const page = (status: number, msg: string, extra: Record<string, string> = {}) =>
  new Response(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">${extra.refresh ? `<meta http-equiv="refresh" content="0;url=${extra.refresh}">` : ""}<title>Live 24-7</title></head><body style="font-family:system-ui;padding:2rem"><p>${msg}</p>${extra.refresh ? `<p><a href="${extra.refresh}">Continuar</a></p>` : ""}</body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", ...(extra.cookie ? { "set-cookie": extra.cookie } : {}) } },
  );

export async function POST(req: Request) {
  // Solo en el dominio principal (allí vive el panel y su cookie).
  if (!isMainHost(req.headers.get("host"))) return new Response("No encontrado", { status: 404 });
  const secret = process.env.LIVE_SSO_SECRETO;
  const cfg = adminConfig();
  if (!secret || secret.length < 32 || !cfg.enabled) return page(404, "El acceso desde la tienda no está configurado.");
  const raw = await readBody(req, 2_000);
  if (raw === null) return page(413, "Solicitud demasiado grande.");
  const f = new URLSearchParams(raw);
  const marca = f.get("marca") ?? "", exp = f.get("exp") ?? "", nonce = f.get("nonce") ?? "", firma = (f.get("firma") ?? "").toLowerCase();
  const DENY = "El enlace no es válido o ya venció. Vuelve a la tienda y pulsa «Configurar en Live» de nuevo.";
  if (!/^[a-z0-9_-]{2,40}$/.test(marca) || !/^\d{9,11}$/.test(exp) || !/^[0-9a-f]{32,64}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(firma))
    return page(400, DENY);
  const store = getStore();
  try {
    if (!(await store.allowSubmit("sso:" + hashIp(clientIp(req)), 20, 10 * 60_000))) return page(429, "Demasiados intentos. Espera unos minutos.");
    const want = Buffer.from(ssoSignature(secret, marca, exp, nonce), "hex");
    if (!timingSafeEqual(want, Buffer.from(firma, "hex"))) return page(401, DENY);
    const now = Math.floor(Date.now() / 1000);
    if (Number(exp) < now || Number(exp) > now + SSO_MAX_SECONDS) return page(401, DENY);
    const brand = (await store.integratedBrands()).find((b) => b.storeKey === marca);
    if (!brand) return page(401, DENY);
    // Un solo uso (dentro de su vigencia).
    if (!(await store.useNonce(createHash("sha256").update(`sso:${nonce}`).digest("hex"), SSO_MAX_SECONDS * 2 + 60))) return page(409, DENY);
    const secure = isHttps(req) || (process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1");
    const token = createSession(cfg.secret!, cfg.generation, Date.now(), { brandId: brand.id });
    const cookie = `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${EDITOR_SECONDS}${secure ? "; Secure" : ""}`;
    console.info(`[sso] sesión de editor abierta para la marca ${marca}`);
    // 200 + redirección desde la propia página: con SameSite=Strict la cookie no viajaría en un 303 que viene de la tienda.
    // Destino opcional: una campaña concreta (la página comprueba que sea de la marca).
    const campana = f.get("campana") ?? "";
    const dest = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(campana) ? `/admin/campanas/${campana}` : "/admin/campanas";
    return page(200, "Entrando al editor de Live…", { cookie, refresh: dest });
  } catch {
    return page(503, "Intenta de nuevo en un momento.");
  }
}
