"use client";
// Medición en el navegador: un id de sesión por pestaña y envío con sendBeacon.
import type { EventType } from "@/server/types";

function sessionId(): string {
  try {
    const k = "lv_sid";
    let v = sessionStorage.getItem(k);
    if (!v) {
      v = crypto.randomUUID();
      sessionStorage.setItem(k, v);
    }
    return v;
  } catch {
    return crypto.randomUUID();
  }
}

export function track(slug: string, type: EventType, at?: number) {
  try {
    const body = JSON.stringify({ slug, type, sessionId: sessionId(), at });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/eventos", blob)) {
      void fetch("/api/eventos", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } });
    }
  } catch {
    /* la medición nunca interrumpe */
  }
}
