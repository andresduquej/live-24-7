"use client";
// Formulario de pedido configurable por campaña (FormDesign): diseño de 1 o 2 pasos, tipografía,
// colores, textos y campos. Al confirmar, lleva a la página de gracias de la campaña.
import { newRequestId } from "@/lib/uuid";
import { useRef, useState, type FormEvent } from "react";
import { DIVIPOLA, municipioOptions, normalizeOrder, validateOrder, whatsappLink, type OrderErrors, type OrderInput } from "@/lib/order";
import { emptyOptions, packChoices, quote, validateItems, type OrderItem, type ProductOptions, type Quote } from "@/lib/pricing";
import { defaultForm, type FieldKey, type FormDesign } from "@/lib/experience";
import { designStyle } from "@/lib/formStyle";
import { formatCop } from "@/lib/campaigns";
import { track } from "@/lib/track";
import { pixel } from "@/lib/pixels";

type Props = {
  slug: string;
  brand: string;
  product: string;
  priceCop?: number;
  options?: ProductOptions;
  whatsapp: string;
  showForm: boolean;
  showWhatsapp: boolean;
  design?: FormDesign;
};

type Errors = OrderErrors & { items?: string; qty?: string; consent?: string };

export function Totals({ q }: { q: Quote }) {
  return (
    <dl className="totals">
      <div><dt>Subtotal ({q.qty} {q.qty === 1 ? "unidad" : "unidades"})</dt><dd>{formatCop(q.subtotalCop)}</dd></div>
      {q.discountCop > 0 && <div className="disc"><dt>Descuento</dt><dd>− {formatCop(q.discountCop)}</dd></div>}
      <div className="tot"><dt>Total · pagas al recibir</dt><dd>{formatCop(q.totalCop)}</dd></div>
    </dl>
  );
}

/** Lo que la página de gracias necesita; se guarda solo en esta pestaña (sessionStorage). */
export type ThanksData = { code: string; order: OrderInput; q: Quote; items: OrderItem[]; eventId: string };
export const thanksKey = (slug: string) => `lv_thanks_${slug}`;

export default function OrderForm({ slug, brand, product, priceCop = 0, options = emptyOptions(), whatsapp, showForm, showWhatsapp, design = defaultForm() }: Props) {
  const choices = packChoices(options, priceCop);
  const hasPick = options.tiers.length > 0 || options.sizes.length > 0 || options.colors.length > 0;
  const [qty, setQty] = useState(1);
  const [items, setItems] = useState<OrderItem[]>([{ size: "", color: "" }]);
  const q = quote(options, priceCop, qty) ?? choices[0];
  const F = design.fields;

  // Dos pasos: 0 = oferta, 1 = datos. Un paso: todo junto. Sin oferta que elegir, siempre un paso.
  const twoSteps = design.layout === "two" && hasPick;
  const [step, setStep] = useState(0);
  const show = (n: number) => !twoSteps || step === n;

  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [dpto, setDpto] = useState("");
  // Un id por pedido: si la red falla y se reintenta, el servidor no lo duplica. También es el event_id
  // de la conversión, para que el píxel y la API de conversiones no la cuenten dos veces.
  const requestId = useRef<string | null>(null);
  const waGeneric = whatsappLink(whatsapp, `Hola, quiero información sobre: ${product}`);
  const started = useRef(false);

  function touch() {
    if (started.current) return;
    started.current = true;
    pixel("InitiateCheckout", { value: q.totalCop, contentName: product });
  }
  function pickQty(n: number) {
    touch();
    setQty(n);
    setErrors((e) => ({ ...e, items: undefined, qty: undefined }));
    setItems((prev) => Array.from({ length: n }, (_, i) => prev[i] ?? prev[prev.length - 1] ?? { size: "", color: "" }));
  }
  const setItem = (i: number, k: keyof OrderItem, v: string) => {
    touch();
    setItems((p) => p.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
    setErrors((e) => ({ ...e, items: undefined, qty: undefined }));
  };
  const itemsError = () => (hasPick ? validateItems(options, q.qty, items).error : null);

  function next() {
    const e = itemsError();
    setErrors(e ? { items: e } : {});
    if (!e) setStep(1);
  }

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (twoSteps && step === 0) return next(); // Enter en la oferta avanza (A-008 H-05)
    const fd = new FormData(ev.currentTarget);
    const order = normalizeOrder({ ...Object.fromEntries(fd), producto: product });
    const found: Errors = validateOrder(order);
    const ie = itemsError();
    if (ie) found.items = ie;
    if (fd.get("consent") !== "on") found.consent = "Debes autorizar el tratamiento de tus datos";
    setErrors(found);
    if (twoSteps && found.items) setStep(0);
    if (Object.keys(found).length) return;
    requestId.current ??= newRequestId();
    setSending(true);
    setFailure(null);
    try {
      const res = await fetch("/api/solicitudes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...order, slug, requestId: requestId.current, qty: q.qty, items: hasPick ? items : [],
          expectedTotalCop: q.totalCop, consent: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors ?? {});
        // La oferta cambió (precio o paquete): hay que recargar para ver la vigente (A-009 R3-02).
        if (data.stale) setStale(true);
        else if (twoSteps && data.errors?.items) setStep(0);
        setFailure(data.message ?? "No se pudo enviar. Intenta de nuevo.");
        return;
      }
      track(slug, "form_submit");
      // Lo que muestra la página de gracias y el WhatsApp es lo que guardó el servidor.
      const thanks: ThanksData = {
        code: data.code, order, q: (data.quote as Quote) ?? q,
        items: validateItems(options, q.qty, items).items, eventId: requestId.current!,
      };
      try {
        sessionStorage.setItem(thanksKey(slug), JSON.stringify(thanks));
      } catch {}
      window.location.assign(`/v/${slug}/gracias`);
    } catch {
      setFailure("Sin conexión. Intenta de nuevo.");
    } finally {
      setSending(false);
    }
  }

  function input(k: FieldKey, extra: { autoComplete: string; inputMode?: "tel" | "email" }) {
    if (!F[k].show) return null;
    const err = errors[k as keyof Errors];
    return (
      <label key={k}>
        {F[k].label}
        <input name={k} autoComplete={extra.autoComplete} inputMode={extra.inputMode} aria-invalid={Boolean(err)} onFocus={touch} />
        {err && <span className="err">{err}</span>}
      </label>
    );
  }

  const consentText = design.consent.replaceAll("{marca}", brand);
  return (
    <section className="lvform" style={designStyle(design)}>
      {showForm && (
        <form onSubmit={submit} noValidate className="form" ref={formRef}>
          {twoSteps && <p className="stepinfo">Paso {step + 1} de 2 · {step === 0 ? design.offerTitle : design.title}</p>}

          {hasPick && (
            <fieldset className="step" hidden={!show(0)}>
              {!twoSteps && <h2>{design.offerTitle}</h2>}
              {choices.length > 1 && (
                <div className="packs" role="radiogroup" aria-label="Oferta">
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
              <Totals q={q} />
              {twoSteps && <button type="button" className="cta" onClick={next}>{design.continueLabel}</button>}
            </fieldset>
          )}

          <fieldset className="step" hidden={!show(1)}>
            {twoSteps && <button type="button" className="link" onClick={() => setStep(0)}>← Cambiar la oferta</button>}
            {!twoSteps && <h2>{design.title}</h2>}
            {input("nombres", { autoComplete: "name" })}
            {input("telefono", { autoComplete: "tel", inputMode: "tel" })}
            <label>
              {F.departamento.label}
              <select name="departamento" value={dpto} onChange={(e) => setDpto(e.target.value)} aria-invalid={Boolean(errors.departamento)}>
                <option value="">Elige…</option>
                {Object.keys(DIVIPOLA).map((d) => <option key={d}>{d}</option>)}
              </select>
              {errors.departamento && <span className="err">{errors.departamento}</span>}
            </label>
            <label>
              {F.municipio.label}
              <select name="municipio" key={dpto} disabled={!dpto} aria-invalid={Boolean(errors.municipio)}>
                <option value="">{dpto ? "Elige…" : "Primero el departamento"}</option>
                {municipioOptions(dpto).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
              {errors.municipio && <span className="err">{errors.municipio}</span>}
            </label>
            {input("direccion", { autoComplete: "street-address" })}
            {input("complemento", { autoComplete: "address-line2" })}
            {input("correo", { autoComplete: "email", inputMode: "email" })}
            {twoSteps || !hasPick ? <Totals q={q} /> : null}
            <label className="consent">
              <input type="checkbox" name="consent" aria-invalid={Boolean(errors.consent)} />
              <span>
                {consentText}
                {design.policyUrl && <> <a href={design.policyUrl} target="_blank" rel="noopener noreferrer">Ver política</a></>}
              </span>
            </label>
            {errors.consent && <span className="err">{errors.consent}</span>}
            {failure && <p className="err" role="alert">{failure}</p>}
            {stale && <button type="button" className="cta" onClick={() => window.location.reload()}>Ver la oferta actualizada</button>}
            <button type="submit" className="cta" disabled={sending || stale}>
              {sending ? "Enviando…" : `${design.submitLabel} · ${formatCop(q.totalCop)}`}
            </button>
          </fieldset>
        </form>
      )}
      {showWhatsapp && (
        <a className="cta wa" onClick={() => { track(slug, "wa_click"); pixel("Contact", {}); }} href={waGeneric}>Escribir por WhatsApp</a>
      )}
    </section>
  );
}
