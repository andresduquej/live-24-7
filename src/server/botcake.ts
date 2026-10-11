// Botcake (API pública, spec oficial developers.botcake.io/botcake.yaml):
//   POST https://botcake.io/api/public_api/v1/pages/{page_id}/flows/send_flow
//   header access-token; cuerpo { psid: "wa_<teléfono>", flow_id, payload }  → { success: true }
// El TEXTO del mensaje es la plantilla de WhatsApp aprobada dentro del flujo de Botcake; nosotros mandamos las
// variables (payload) que la plantilla usa como {{link}}, {{producto}}, {{marca}}.
// Configuración por marca (clave = brands.store_key): BOTCAKE_PAGE_<CLAVE> y BOTCAKE_TOKEN_<CLAVE>.
type Fetch = typeof fetch;
export const BOTCAKE_API = "https://botcake.io/api/public_api/v1";

export type BotcakeConfig = { pageId: string; token: string };
export function botcakeConfig(key: string | null | undefined, env: Record<string, string | undefined> = process.env): BotcakeConfig | null {
  if (!key || !/^[a-z0-9_]{2,30}$/.test(key)) return null;
  const pageId = env[`BOTCAKE_PAGE_${key.toUpperCase()}`], token = env[`BOTCAKE_TOKEN_${key.toUpperCase()}`];
  if (!pageId || !/^[A-Za-z0-9_]{3,80}$/.test(pageId) || !token) return null;
  return { pageId, token };
}

/** uncertain: no se sabe si Botcake lo envió (tiempo agotado) → no se reenvía, se revisa (A11-02). */
export type SendResult = { ok: true } | { ok: false; temporary: boolean; uncertain?: boolean; why: string };

export async function sendFlow(
  cfg: BotcakeConfig, whatsapp: string, flowId: number, payload: Record<string, string>,
  opts: { fetch?: Fetch; base?: string } = {},
): Promise<SendResult> {
  try {
    const res = await (opts.fetch ?? fetch)(`${opts.base ?? BOTCAKE_API}/pages/${encodeURIComponent(cfg.pageId)}/flows/send_flow`, {
      method: "POST",
      headers: { "access-token": cfg.token, "content-type": "application/json" },
      body: JSON.stringify({ psid: `wa_${whatsapp}`, flow_id: flowId, payload }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    // Botcake puede responder HTTP 200 con success:false (errores de negocio).
    if (res.ok && data.success === true) return { ok: true };
    const temporary = res.status === 429 || res.status >= 500;
    return { ok: false, temporary, why: `Botcake HTTP ${res.status}${data.success === false ? " (success:false)" : ""}` };
  } catch (e) {
    const timeout = (e as Error).name === "TimeoutError";
    return { ok: false, temporary: !timeout, uncertain: timeout, why: timeout ? "Botcake: tiempo agotado (puede haberse enviado)" : "Botcake: sin conexión" };
  }
}
