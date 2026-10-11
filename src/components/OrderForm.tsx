"use client";

import { newRequestId } from "@/lib/uuid";
import { useRef, useState, type FormEvent } from "react";
import { DIVIPOLA, municipioOptions, normalizeOrder, orderWhatsappText, validateOrder, whatsappLink, type OrderErrors, type OrderInput } from "@/lib/order";
import { emptyOptions, packChoices, quote, validateItems, type OrderItem, type ProductOptions, type Quote } from "@/lib/pricing";
import { formatCop } from "@/lib/campaigns";
import { track } from "@/lib/track";

type Props = {
  slug: string;
  product: string;
  priceCop?: number;
  options?: ProductOptions;
  whatsapp: string;
  showForm: boolean;
  showWhatsapp: boolean;
  steps?: boolean;
};

const FIELDS = [
  { name: "nombres", label: "Nombres completos", autoComplete: "name" },
  { name: "telefono", label: "Número de celular", autoComplete: "tel", inputMode: "tel" as const },
  { name: "direccion", label: "Dirección", autoComplete: "street-address" },
  { name: "complemento", label: "Complemento (apto, barrio…) — opcional", autoComplete: "address-line2" },
  { name: "correo", label: "Correo electrónico — opcional", autoComplete: "email", inputMode: "email" as const },
] as const;

type Errors = OrderErrors & { items?: string; qty?: string };

export function Totals({ q }: { q: Quote }) {
  return (
    <dl className="totals">
      <div><dt>Subtotal ({q.qty} {q.qty === 1 ? "unidad" : "unidades"})</dt><dd>{formatCop(q.subtotalCop)}</dd></div>
      {q.discountCop > 0 && <div className="disc"><dt>Descuento</dt><dd>− {formatCop(q.discountCop)}</dd></div>}
      <div className="tot"><dt>Total · pagas al recibir</dt><dd>{formatCop(q.totalCop)}</dd></div>
    </dl>
  );
}

export default function OrderForm({ slug, product, priceCop = 0, options = emptyOptions(), whatsapp, showForm, showWhatsapp, steps = false }: Props) {
  // Paquete y variantes (talla/color por unidad). El total final lo calcula el servidor.
  const choices = packChoices(options, priceCop);
  const hasPick = options.tiers.length > 0 || options.sizes.length > 0 || options.colors.length > 0;
  const [qty, setQty] = useState(1);
  const [items, setItems] = useState<OrderItem[]>([{ size: "", color: "" }]);
  const q = quote(options, priceCop, qty) ?? choices[0];
  function pickQty(n: number) {
    setQty(n);
    setErrors((e) => ({ ...e, items: undefined, qty: undefined }));
    setItems((prev) => Array.from({ length: n }, (_, i) => prev[i] ?? prev[prev.length - 1] ?? { size: "", color: "" }));
  }
  const setItem = (i: number, k: keyof OrderItem, v: string) => {
    setItems((p) => p.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
    setErrors((e) => ({ ...e, items: undefined, qty: undefined })); // el aviso se va al corregir
  };

  // Pasos (estilo WhatsApp Flows): [elige] → tus datos → entrega.
  const first = hasPick ? 0 : 1;
  const total = hasPick ? 3 : 2;
  const [step, setStep] = useState(first);
  const STEP_NAME = ["Elige tu pedido", "Tus datos", "Entrega · pagas al recibir"];

  const [sent, setSent] = useState<{ order: OrderInput; q: Quote; items: OrderItem[] } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [code, setCode] = useState<string | null>(null);
  const [stored, setStored] = useState(true);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [dpto, setDpto] = useState("");
  // Un id por pedido: si la red falla y se reintenta, el servidor no lo duplica.
  const requestId = useRef<string | null>(null);
  const waGeneric = whatsappLink(whatsapp, `Hola, quiero información sobre: ${product}`);

  const itemsError = () => (hasPick ? validateItems(options, q.qty, items).error : null);

  function next() {
    if (step === 0) {
      const e = itemsError();
      setErrors(e ? { items: e } : {});
      if (!e) setStep(1);
      return;
    }
    const f = formRef.current;
    if (!f) return;
    const found = validateOrder(normalizeOrder({ ...Object.fromEntries(new FormData(f)), producto: product }));
    const mine: Errors = {};
    for (const k of ["nombres", "telefono"] as const) if (found[k]) mine[k] = found[k];
    setErrors(mine);
    if (!Object.keys(mine).length) setStep(2);
  }

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    // Enter antes del último paso avanza, no envía (A-008 H-05).
    if (steps && step < 2) return next();
    const order = normalizeOrder({ ...Object.fromEntries(new FormData(ev.currentTarget)), producto: product });
    const found: Errors = validateOrder(order);
    const ie = itemsError();
    if (ie) found.items = ie;
    setErrors(found);
    if (steps) {
      if (found.items) setStep(0);
      else if (found.nombres || found.telefono) setStep(1);
    }
    if (Object.keys(found).length) return;
    requestId.current ??= newRequestId();
    setSending(true);
    setFailure(null);
    try {
      const res = await fetch("/api/solicitudes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...order, slug, requestId: requestId.current, qty: q.qty, items: hasPick ? items : [], expectedTotalCop: q.totalCop }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors ?? {});
        // La oferta cambió (precio o paquete): hay que recargar para ver la vigente (A-009 R3-02).
        if (data.stale) setStale(true);
        else if (steps && data.errors?.items) setStep(first);
        setFailure(data.message ?? "No se pudo enviar. Intenta de nuevo.");
        return;
      }
      track(slug, "form_submit");
      setStored(data.stored !== false);
      // Lo que muestra la confirmación y el WhatsApp es lo que guardó el servidor.
      setSent({ order, q: (data.quote as Quote) ?? q, items: validateItems(options, q.qty, items).items });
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
        <p>Tu código es <strong>{code}</strong>. Pagas <strong>{formatCop((sent?.q ?? q).totalCop)}</strong> al recibir.</p>
        {!stored && <p className="err">Modo local: este pedido no se guardó en la base de datos.</p>}
        {showWhatsapp && (
          <a
            className="cta wa"
            onClick={() => track(slug, "wa_click")}
            href={whatsappLink(whatsapp, sent ? orderWhatsappText(code, sent.order, sent.q, sent.items) : `Hola, hice el pedido ${code} de ${product}.`)}
          >
            Enviar mi pedido por WhatsApp
          </a>
        )}
      </section>
    );
  }

  const show = (n: number) => !steps || step === n;
  return (
    <section>
      {showForm && (
        <form onSubmit={submit} noValidate className="form" ref={formRef}>
          {steps ? (
            <p className="stepinfo">Paso {step - first + 1} de {total} · {STEP_NAME[step]}</p>
          ) : (
            <h2>Pide con pago contra entrega</h2>
          )}

          {hasPick && (
            <fieldset className="step" hidden={!show(0)}>
              {choices.length > 1 && (
                <div className="packs" role="radiogroup" aria-label="Paquete">
                  {choices.map((c) => (
                    <label key={c.qty} className={`pack${c.qty === q.qty ? " on" : ""}`}>
                      <input type="radio" name="pack" checked={c.qty === q.qty} onChange={() => pickQty(c.qty)} />
                      <span className="packname">{c.label}</span>
                      <span className="packprice">{formatCop(c.totalCop)}</span>
                      {c.discountCop > 0 && <span className="packsave">Ahorras {formatCop(c.discountCop)}</span>}
                    </label>
                  ))}
                </div>
              )}
              {(options.sizes.length > 0 || options.colors.length > 0) &&
                items.slice(0, q.qty).map((it, i) => (
                  <div key={i} className="unit">
                    <span className="unitn">{q.qty > 1 ? `Unidad ${i + 1}` : "Tu elección"}</span>
                    {options.sizes.length > 0 && (
                      <select aria-label={`Talla unidad ${i + 1}`} value={it.size} onChange={(e) => setItem(i, "size", e.target.value)}>
                        <option value="">Talla…</option>
                        {options.sizes.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    )}
                    {options.colors.length > 0 && (
                      <select aria-label={`Color unidad ${i + 1}`} value={it.color} onChange={(e) => setItem(i, "color", e.target.value)}>
                        <option value="">Color…</option>
                        {options.colors.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    )}
                  </div>
                ))}
              {errors.items && <span className="err">{errors.items}</span>}
              {errors.qty && <span className="err">{errors.qty}</span>}
              <Totals q={q} />
              {steps && <button type="button" className="cta" onClick={next}>Continuar →</button>}
            </fieldset>
          )}

          <fieldset className="step" hidden={!show(1)}>
            {steps && step > first && <button type="button" className="link" onClick={() => setStep(step - 1)}>← Volver</button>}
            {FIELDS.slice(0, 2).map((f) => field(f))}
            {steps && <button type="button" className="cta" onClick={next}>Continuar →</button>}
          </fieldset>

          <fieldset className="step" hidden={!show(2)}>
            {steps && <button type="button" className="link" onClick={() => setStep(1)}>← Volver</button>}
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
            {steps && hasPick ? <Totals q={q} /> : <p className="method">Pago: <strong>contra entrega</strong></p>}
            {failure && <p className="err" role="alert">{failure}</p>}
            {stale && <button type="button" className="cta" onClick={() => window.location.reload()}>Ver la oferta actualizada</button>}
            <button type="submit" className="cta" disabled={sending || stale}>
              {sending ? "Enviando…" : `Confirmar pedido · ${formatCop(q.totalCop)}`}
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
