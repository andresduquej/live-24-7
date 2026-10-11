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
      ready = fetch("/api/eventos", { method: "POST", body, headers: { "content-type": "application/json" }, credentials: "same-origin" })
        .then(() => undefined)
        .catch(() => undefined)
        .finally(() => {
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
