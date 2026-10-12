// Navegador: permiso de la oferta con cuenta regresiva (D-60). Uno por visitante y campaña durante 24 h,
// compartido entre el live y la página del pedido (también en otras pestañas). Va ligado a la cookie HttpOnly del
// visitante (A15-01); «lv_offer2_» descarta los permisos guardados antes de ese cambio (ya no valdrían).
export type FlashTicket = { token: string; endsAt: number; at: number };
const KEY = (slug: string) => `lv_offer2_${slug}`;
const pending = new Map<string, Promise<FlashTicket | null>>();

export function readFlash(slug: string): FlashTicket | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY(slug)) ?? "null") as FlashTicket | null;
    return t && typeof t.token === "string" && Number.isFinite(t.endsAt) && Date.now() - t.at < 86_400_000 ? t : null;
  } catch {
    return null;
  }
}

export function ensureFlash(slug: string): Promise<FlashTicket | null> {
  const have = readFlash(slug);
  if (have) return Promise.resolve(have);
  if (!pending.has(slug)) {
    pending.set(
      slug,
      fetch("/api/oferta", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug }) })
        .then(async (r) => {
          if (!r.ok) return null;
          const d = (await r.json()) as { token: string; endsAt: number };
          const t = { token: d.token, endsAt: d.endsAt, at: Date.now() };
          try {
            localStorage.setItem(KEY(slug), JSON.stringify(t));
          } catch {}
          return t;
        })
        .catch(() => null)
        .finally(() => pending.delete(slug)),
    );
  }
  return pending.get(slug)!;
}
