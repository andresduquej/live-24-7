"use client";
// "Avísame del próximo live u ofertas" (D-35): correo y/o WhatsApp con autorización expresa.
import { newRequestId } from "@/lib/uuid";
import { useRef, useState, type FormEvent } from "react";
import type { NotifyAsk } from "@/lib/experience";
import { validateLead, type LeadErrors } from "@/lib/lead";
import { pixel } from "@/lib/pixels";

export default function NotifyForm({ slug, ask, consent }: { slug: string; ask: NotifyAsk; consent: string }) {
  const [errors, setErrors] = useState<LeadErrors>({});
  const [done, setDone] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const requestId = useRef<string | null>(null);

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const data = { email: String(f.get("email") ?? ""), whatsapp: String(f.get("whatsapp") ?? ""), consent: f.get("consent") === "on" };
    const found = validateLead(data, ask).errors;
    setErrors(found);
    if (Object.keys(found).length) return;
    requestId.current ??= newRequestId();
    setSending(true);
    setFailure(null);
    try {
      const res = await fetch("/api/avisos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...data, slug, requestId: requestId.current }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrors(out.errors ?? {});
        setFailure(out.message ?? "No se pudo enviar. Intenta de nuevo.");
        return;
      }
      pixel("Lead", { eventId: requestId.current ?? undefined });
      setDone(true);
    } catch {
      setFailure("Sin conexión. Intenta de nuevo.");
    } finally {
      setSending(false);
    }
  }

  if (done) return <p className="done">✅ ¡Listo! Te avisaremos del próximo live y de las ofertas.</p>;
  return (
    <form className="form" onSubmit={submit} noValidate>
      {ask !== "email" && (
        <label>
          WhatsApp
          <input name="whatsapp" inputMode="tel" autoComplete="tel" placeholder="300 123 4567" aria-invalid={Boolean(errors.whatsapp)} />
          {errors.whatsapp && <span className="err">{errors.whatsapp}</span>}
        </label>
      )}
      {ask !== "whatsapp" && (
        <label>
          Correo electrónico
          <input name="email" type="email" inputMode="email" autoComplete="email" aria-invalid={Boolean(errors.email)} />
          {errors.email && <span className="err">{errors.email}</span>}
        </label>
      )}
      <label className="consent">
        <input type="checkbox" name="consent" aria-invalid={Boolean(errors.consent)} />
        <span>{consent}</span>
      </label>
      {errors.consent && <span className="err">{errors.consent}</span>}
      {failure && <p className="err" role="alert">{failure}</p>}
      <button type="submit" className="cta" disabled={sending}>{sending ? "Enviando…" : "Avisarme"}</button>
    </form>
  );
}
