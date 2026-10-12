// «Configurar en Live ↗» sin contraseña (A8, decisión 3 de Andrés), con el formulario que la tienda ya envía
// (RESPUESTA-5 §6, D-65): v=1, aud=live, marca, sub, rol=editor, exp, nonce, firma (+ campana opcional).
// A15-02: aquí NO se abre la sesión. Se valida la firma, se gasta el nonce y se deja una sesión PENDIENTE (cookie
// firmada de 5 min); la página pasa a /api/integracion/sso/confirmar, donde el comerciante ve la marca y confirma.
import { createHash } from "node:crypto";
import { adminConfig, isHttps } from "@/server/auth";
import { isMainHost } from "@/server/domains";
import { clientIp, getStore, hashIp, readBody } from "@/server/store";
import { checkSsoForm, createPending, ssoConfigured, ssoPage, SSO_MAX_SECONDS, SSO_PENDING_COOKIE, SSO_PENDING_SECONDS } from "@/server/sso";

const DENY = "<p>El enlace no es válido o ya venció. Vuelve a la tienda y pulsa «Configurar en Live» de nuevo.</p>";

export async function POST(req: Request) {
  // Solo en el dominio principal (allí viven el panel y su cookie).
  if (!isMainHost(req.headers.get("host"))) return new Response("No encontrado", { status: 404 });
  const cfg = adminConfig();
  if (!cfg.enabled || !ssoConfigured()) return ssoPage(404, "Acceso no configurado", "<p>El acceso desde la tienda no está configurado.</p>");
  const raw = await readBody(req, 2_000);
  if (raw === null) return ssoPage(413, "No se pudo entrar", "<p>Solicitud demasiado grande.</p>");
  const store = getStore();
  try {
    if (!(await store.allowSubmit("sso:" + hashIp(clientIp(req)), 20, 10 * 60_000))) return ssoPage(429, "Espera un momento", "<p>Demasiados intentos. Espera unos minutos.</p>");
    const f = checkSsoForm(new URLSearchParams(raw));
    if ("status" in f) return ssoPage(f.status, "No se pudo entrar", DENY);
    const brand = (await store.integratedBrands()).find((b) => b.storeKey === f.marca);
    if (!brand) return ssoPage(401, "No se pudo entrar", DENY);
    // Un solo uso (dentro de su vigencia).
    if (!(await store.useNonce(createHash("sha256").update(`sso:${f.marca}:${f.nonce}`).digest("hex"), SSO_MAX_SECONDS * 2 + 60)))
      return ssoPage(409, "No se pudo entrar", DENY);
    const { token } = createPending(cfg.secret!, { brandId: brand.id, marca: f.marca, sub: f.sub, campana: f.campana });
    const secure = isHttps(req) || (process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1");
    // Lax: la cookie pendiente solo sirve para la pantalla de confirmación (que exige mismo origen al confirmar).
    const cookie = `${SSO_PENDING_COOKIE}=${token}; Path=/api/integracion/sso; HttpOnly; SameSite=Lax; Max-Age=${SSO_PENDING_SECONDS}${secure ? "; Secure" : ""}`;
    console.info(`[sso] acceso pedido por la tienda para la marca ${f.marca} (${f.sub}); falta confirmar`);
    // 200 + paso desde la propia página: así la pantalla de confirmación recibe las cookies SameSite=Strict del panel
    // (y puede avisar si hay otra sesión abierta). Sin campos en la URL.
    return ssoPage(200, "Abriendo Live…", `<p>Un momento…</p><a class="btn" href="/api/integracion/sso/confirmar">Continuar</a>`, {
      cookies: [cookie], refresh: "/api/integracion/sso/confirmar",
    });
  } catch {
    return ssoPage(503, "No se pudo entrar", "<p>Intenta de nuevo en un momento.</p>");
  }
}
