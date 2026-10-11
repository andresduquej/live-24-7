"use client";
// Medición en el navegador. La sesión la emite el servidor (cookie HttpOnly) con el primer 'view';
// los demás eventos esperan a que exista para no perderse (A-005 M-01).
import type { EventType } from "@/server/types";

let ready: Promise<void> | null = null;
let isReady = false;

function beacon(body: string) {
  const blob = new Blob([body], { type: "application/json" });
  if (!navigator.sendBeacon?.("/api/eventos", blob)) {
    void fetch("/api/eventos", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } });
  }
}

export function track(slug: string, type: EventType, at?: number) {
  try {
    const body = JSON.stringify({ slug, type, at });
    if (type === "view" && !ready) {
      // Hasta 3 intentos (0, 1 y 3 s): si el primer 'view' falla, la pestaña no pierde la medición (A-006 A6-13).
      const send = (attempt: number): Promise<void> =>
        fetch("/api/eventos", { method: "POST", body, keepalive: true, credentials: "same-origin", headers: { "content-type": "application/json" } })
          .then((r) => {
            if (!r.ok) throw new Error(String(r.status));
          })
          .catch(() => (attempt < 2 ? new Promise<void>((ok) => setTimeout(ok, 1000 * 2 ** attempt)).then(() => send(attempt + 1)) : undefined));
      ready = send(0).finally(() => {
        isReady = true;
      });
      return;
    }
    if (isReady || !ready) beacon(body);
    else void ready.then(() => beacon(body));
  } catch {
    /* la medición nunca interrumpe */
  }
}
