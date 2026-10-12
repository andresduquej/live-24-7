// Confirmación del acceso desde la tienda (A15-02). GET: pantalla con la marca, el destino y, si las hay, la sesión
// del operador u otra marca abiertas en este navegador. POST (mismo origen, un solo uso): abre la sesión de editor.
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import {
  adminConfig, createSession, EDITOR_SECONDS, isHttps, revokeSession, sameOrigin, SESSION_COOKIE, sessionExpiry, sessionHash, sessionRole,
} from "@/server/auth";
import { tokenRole } from "@/server/adminGuard";
import { isMainHost } from "@/server/domains";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { escHtml as esc, readPending, ssoPage, SSO_PENDING_COOKIE, SSO_PENDING_SECONDS, type SsoPending } from "@/server/sso";

export const dynamic = "force-dynamic";
const EXPIRED = "<p>Este acceso venció o ya se usó. Vuelve a la tienda y pulsa «Configurar en Live» de nuevo.</p>";

/** Destino dentro del editor: la campaña pedida si es de esa marca; si no, la lista de sus lives. */
async function destination(p: SsoPending): Promise<{ path: string; label: string }> {
  if (p.campana) {
    const c = await getStore().campaignSlugById(p.campana).catch(() => null);
    if (c && c.storeKey === p.marca) return { path: `/admin/campanas/${p.campana}`, label: `el live «${c.slug}»` };
  }
  return { path: "/admin/campanas", label: "la lista de sus lives" };
}

export async function GET(req: Request) {
  if (!isMainHost(req.headers.get("host"))) return new Response("No encontrado", { status: 404 });
  const cfg = adminConfig();
  if (!cfg.enabled) return ssoPage(404, "Acceso no configurado", "<p>El acceso desde la tienda no está configurado.</p>");
  const jar = await cookies();
  const p = readPending(jar.get(SSO_PENDING_COOKIE)?.value, cfg.secret);
  if (!p) return ssoPage(401, "No se pudo entrar", EXPIRED);
  try {
    const store = getStore();
    const brand = (await store.brandInfo(p.brandId))?.name || p.marca;
    const dest = await destination(p);
    const role = await tokenRole(jar.get(SESSION_COOKIE)?.value);
    let warn = "";
    if (role === "admin") warn = `<p class="warn">En este navegador está abierta la <b>sesión del operador de Live</b>. Si entras como editor de «${esc(brand)}», esa sesión se cerrará aquí.</p>`;
    else if (role && role.brandId !== p.brandId) {
      const other = (await store.brandInfo(role.brandId).catch(() => null))?.name || "otra marca";
      warn = `<p class="warn">Tienes abierta la sesión de editor de «${esc(other)}». Si continúas, se cerrará.</p>`;
    }
    const body =
      `<p>La tienda pide abrir el editor de Live de <b>«${esc(brand)}»</b> para ${esc(dest.label)} (usuario <code>${esc(p.sub)}</code>).</p>${warn}` +
      `<p>La sesión dura 2 horas y solo permite editar los lives de esa marca.</p>` +
      `<form method="post" action="/api/integracion/sso/confirmar"><input type="hidden" name="t" value="${esc(p.jti)}"><button type="submit">Entrar como editor de «${esc(brand)}»</button></form>` +
      (role === "admin" ? `<a class="btn" href="${esc(dest.path)}">Seguir como operador</a>` : `<p><small>Si no lo pediste tú, cierra esta pestaña.</small></p>`);
    return ssoPage(200, "Entrar al editor de Live", body);
  } catch {
    return ssoPage(503, "No se pudo entrar", "<p>Intenta de nuevo en un momento.</p>");
  }
}

export async function POST(req: Request) {
  if (!isMainHost(req.headers.get("host"))) return new Response("No encontrado", { status: 404 });
  const cfg = adminConfig();
  if (!cfg.enabled) return ssoPage(404, "Acceso no configurado", "<p>El acceso desde la tienda no está configurado.</p>");
  // Solo desde la pantalla de confirmación de Live (un sitio ajeno no puede confirmar por el comerciante).
  if (!sameOrigin(req)) return ssoPage(403, "No se pudo entrar", "<p>Confirma desde la pantalla de Live.</p>");
  const raw = await readBody(req, 500);
  if (raw === null) return ssoPage(413, "No se pudo entrar", "<p>Solicitud demasiado grande.</p>");
  const jar = await cookies();
  const p = readPending(jar.get(SSO_PENDING_COOKIE)?.value, cfg.secret);
  const t = Buffer.from(new URLSearchParams(raw).get("t") ?? "");
  if (!p || t.length !== Buffer.byteLength(p.jti) || !timingSafeEqual(t, Buffer.from(p.jti))) return ssoPage(401, "No se pudo entrar", EXPIRED);
  const store = getStore();
  try {
    if (!(await store.allowSubmit("sso-ok:" + hashIp(clientIp(req)), 30, 10 * 60_000))) return ssoPage(429, "Espera un momento", "<p>Demasiados intentos. Espera unos minutos.</p>");
    const brand = (await store.integratedBrands()).find((b) => b.id === p.brandId && b.storeKey === p.marca);
    if (!brand) return ssoPage(401, "No se pudo entrar", EXPIRED);
    if (!(await store.useNonce(createHash("sha256").update(`sso-ok:${p.jti}`).digest("hex"), SSO_PENDING_SECONDS + 60)))
      return ssoPage(409, "No se pudo entrar", EXPIRED);
    // La sesión anterior de este navegador (operador u otra marca) se cierra de verdad, no solo se pisa la cookie.
    const prev = jar.get(SESSION_COOKIE)?.value;
    if (prev && sessionRole(prev, cfg.secret, Date.now(), cfg.generation)) {
      revokeSession(prev, cfg.secret, cfg.generation);
      await store.revokeSessionHash(sessionHash(prev), new Date(sessionExpiry(prev))).catch((err: Error) =>
        console.error("[sso] no se pudo guardar la revocación de la sesión anterior:", err.message),
      );
    }
    const dest = await destination(p);
    const secure = isHttps(req) || (process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1");
    const h = new Headers({ location: dest.path, "cache-control": "no-store", "referrer-policy": "no-referrer" });
    h.append("set-cookie", `${SESSION_COOKIE}=${createSession(cfg.secret!, cfg.generation, Date.now(), { brandId: brand.id })}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${EDITOR_SECONDS}${secure ? "; Secure" : ""}`);
    h.append("set-cookie", `${SSO_PENDING_COOKIE}=; Path=/api/integracion/sso; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`);
    console.info(`[sso] sesión de editor abierta para la marca ${p.marca} (${p.sub})`);
    return new Response(null, { status: 303, headers: h });
  } catch {
    return ssoPage(503, "No se pudo entrar", "<p>Intenta de nuevo en un momento.</p>");
  }
}
