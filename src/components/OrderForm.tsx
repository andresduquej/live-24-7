"use client";

import { newRequestId } from "@/lib/uuid";
import { useRef, useState, type FormEvent } from "react";
import { DIVIPOLA, municipioOptions, normalizeOrder, orderWhatsappText, validateOrder, whatsappLink, type OrderErrors, type OrderInput } from "@/lib/order";
import { track } from "@/lib/track";

type Props = { slug: string; product: string; priceCop?: number; whatsapp: string; showForm: boolean; showWhatsapp: boolean; steps?: boolean };

const FIELDS = [
  { name: "nombres", label: "Nombres completos", autoComplete: "name" },
  { name: "telefono", label: "Número de celular", autoComplete: "tel", inputMode: "tel" as const },
  { name: "direccion", label: "Dirección", autoComplete: "street-address" },
  { name: "complemento", label: "Complemento (apto, barrio…) — opcional", autoComplete: "address-line2" },
  { name: "correo", label: "Correo electrónico — opcional", autoComplete: "email", inputMode: "email" as const },
] as const;

export default function OrderForm({ slug, product, priceCop = 0, whatsapp, showForm, showWhatsapp, steps = false }: Props) {
  const [sent, setSent] = useState<OrderInput | null>(null);
  // Por pasos (estilo WhatsApp Flows) dentro de la hoja del live: 1) contacto 2) entrega.
  const [step, setStep] = useState(1);
  const formRef = useRef<HTMLFormElement>(null);
  function next() {
    const f = formRef.current;
    if (!f) return;
    const found = validateOrder(normalizeOrder({ ...Object.fromEntries(new FormData(f)), producto: product }));
    const mine: OrderErrors = {};
    for (const k of ["nombres", "telefono"] as const) if (found[k]) mine[k] = found[k];
    setErrors(mine);
    if (!Object.keys(mine).length) setStep(2);
  }
  const [errors, setErrors] = useState<OrderErrors>({});
  const [code, setCode] = useState<string | null>(null);
  const [stored, setStored] = useState(true);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [dpto, setDpto] = useState("");
  // Un id por pedido: si la red falla y se reintenta, el servidor no lo duplica.
  const requestId = useRef<string | null>(null);
  const waGeneric = whatsappLink(whatsapp, `Hola, quiero información sobre: ${product}`);

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    // Enter en el paso 1 avanza, no envía (A-008 H-05).
    if (steps && step === 1) return next();
    const order = normalizeOrder({ ...Object.fromEntries(new FormData(ev.currentTarget)), producto: product });
    const found = validateOrder(order);
    setErrors(found);
    if (steps && (found.nombres || found.telefono)) setStep(1);
    if (Object.keys(found).length) return;
    requestId.current ??= newRequestId();
    setSending(true);
    setFailure(null);
    try {
      const res = await fetch("/api/solicitudes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...order, slug, requestId: requestId.current }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors ?? {});
        setFailure(data.message ?? "No se pudo enviar. Intenta de nuevo.");
        return;
      }
      track(slug, "form_submit");
      setStored(data.stored !== false);
      setSent(order);
      setCode(data.code);
    } catch {
      setFailure("Sin conexión. Intenta de nuevo.");
    } finally {
      setSending(false);
    }
  }

  function field(f: (typeof FIELDS)[number]) {
    return (
      <label key={f.name}>
        {f.label}
        <input
          name={f.name}
          autoComplete={f.autoComplete}
          inputMode={"inputMode" in f ? f.inputMode : undefined}
          aria-invalid={Boolean(errors[f.name])}
        />
        {errors[f.name] && <span className="err">{errors[f.name]}</span>}
      </label>
    );
  }

  if (code) {
    return (
      <section className="done">
        <h2>¡Pedido recibido!</h2>
        <p>Tu código es <strong>{code}</strong>. Pagas al recibir.</p>
        {!stored && <p className="err">Modo local: este pedido no se guardó en la base de datos.</p>}
        {showWhatsapp && (
          <a
            className="cta wa"
            onClick={() => track(slug, "wa_click")}
            href={whatsappLink(whatsapp, sent ? orderWhatsappText(code, sent, priceCop) : `Hola, hice el pedido ${code} de ${product}.`)}
          >
            Enviar mi pedido por WhatsApp
          </a>
        )}
      </section>
    );
  }

  return (
    <section>
      {showForm && (
        <form onSubmit={submit} noValidate className="form" ref={formRef}>
          {steps ? (
            <p className="stepinfo">Paso {step} de 2 · {step === 1 ? "Tus datos" : "Entrega · pagas al recibir"}</p>
          ) : (
            <h2>Pide con pago contra entrega</h2>
          )}
          <fieldset className="step" hidden={steps && step !== 1}>
          {FIELDS.slice(0, 2).map((f) => field(f))}
          {steps && (
            <button type="button" className="cta" onClick={next}>Continuar →</button>
          )}
          </fieldset>
          <fieldset className="step" hidden={steps && step !== 2}>
          {steps && (
            <button type="button" className="link" onClick={() => setStep(1)}>← Volver</button>
          )}
          <label>
            Departamento
            <select name="departamento" value={dpto} onChange={(e) => setDpto(e.target.value)} aria-invalid={Boolean(errors.departamento)}>
              <option value="">Elige…</option>
              {Object.keys(DIVIPOLA).map((d) => <option key={d}>{d}</option>)}
            </select>
            {errors.departamento && <span className="err">{errors.departamento}</span>}
          </label>
          <label>
            Municipio
            <select name="municipio" key={dpto} disabled={!dpto} aria-invalid={Boolean(errors.municipio)}>
              <option value="">{dpto ? "Elige…" : "Primero el departamento"}</option>
              {municipioOptions(dpto).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
            {errors.municipio && <span className="err">{errors.municipio}</span>}
          </label>
          {FIELDS.slice(2).map((f) => field(f))}
          <p className="method">Pago: <strong>contra entrega</strong></p>
          {failure && <p className="err" role="alert">{failure}</p>}
          <button type="submit" className="cta" disabled={sending}>
            {sending ? "Enviando…" : "Confirmar pedido"}
          </button>
          </fieldset>
        </form>
      )}
      {showWhatsapp && (
        <a className="cta wa" onClick={() => track(slug, "wa_click")} href={waGeneric}>Escribir por WhatsApp</a>
      )}
    </section>
  );
}
