"use client";
// Checkout contra entrega configurable por campaña (D-42/D-44).
//  Flujo «steps»:   Oferta → Envío → (Upsell 1 clic) → página de gracias.
//  Flujo «compact»: Oferta + envío juntos → (Upsell) → gracias en ventana emergente.
// Diseño: plantilla + colores/fuente/redondeo editables (variables CSS de designStyle).
import { newRequestId } from "@/lib/uuid";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { departamentosFor, municipioOptions, normalizeOrder, orderWhatsappText, validateOrder, whatsappLink, type OrderErrors, type OrderInput } from "@/lib/order";
import { afterFlash, emptyOptions, packChoices, quote, sizeExtraOf, validateItems, withExtras, type OrderItem, type ProductOptions, type Quote } from "@/lib/pricing";
import { defaultForm, flashExtraCop, textHash, type FieldKey, type Flash, type FormDesign } from "@/lib/experience";
import { ensureFlash, type FlashTicket } from "@/lib/flashClient";
import { designStyle } from "@/lib/formStyle";
import { formatCop } from "@/lib/campaigns";
import { track } from "@/lib/track";
import { pixel } from "@/lib/pixels";

type Props = {
  slug: string;
  brand: string;
  product: string;
  description?: string;
  priceCop?: number;
  options?: ProductOptions;
  whatsapp: string;
  showForm: boolean;
  showWhatsapp: boolean;
  design?: FormDesign;
  /** Fotos del producto (vitrina de la campaña). */
  images?: string[];
  /** Oferta con cuenta regresiva (D-60): en modo «precio», al vencer cada unidad pasa al precio de después. */
  flash?: Flash;
  storeUrl?: string;
  storeLabel?: string;
  /** Dentro del live: las gracias se muestran en la misma ventana y al cerrar se sigue viendo el video. */
  onDone?: () => void;
};

type Errors = OrderErrors & { items?: string; qty?: string; consent?: string };
export type Upsold = { name: string; cop: number } | null;

/** Lo que muestra la página / ventana de gracias; se guarda solo en esta pestaña (sessionStorage). */
export type ThanksData = { code: string; order: OrderInput; q: Quote; items: OrderItem[]; eventId: string; upsell?: Upsold; totalCop?: number };
export const thanksKey = (slug: string) => `lv_thanks_${slug}`;
const totalOf = (d: ThanksData) => d.totalCop ?? d.q.totalCop;

// ── Íconos (SVG en línea, sin dependencias) ───────────────────────────────
export const I = {
  user: <path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5Z" />,
  phone: <path d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm5 17a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM7 4v13h10V4Z" />,
  pin: <path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 14.5 9 2.5 2.5 0 0 1 12 11.5Z" />,
  home: <path d="M12 3 2 11h3v9h5v-6h4v6h5v-9h3Z" />,
  mail: <path d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm9 7 8-5H4Zm0 2L4 9v8h16V9Z" />,
  map: <path d="m15 4-6-2-7 3v17l7-3 6 2 7-3V1Zm-1 15.3-4-1.4V4.7l4 1.4Z" />,
  check: <path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4Z" />,
  wa: <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.8 14.1c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1a17 17 0 0 1-1.8-.7 13.7 13.7 0 0 1-5.2-4.6 5.9 5.9 0 0 1-1.2-3.1 3.4 3.4 0 0 1 1-2.5 1.1 1.1 0 0 1 .8-.4h.6c.2 0 .4 0 .7.5l.9 2.2a.6.6 0 0 1 0 .6 2.3 2.3 0 0 1-.4.6c-.2.2-.4.4-.2.8a8.5 8.5 0 0 0 1.6 2 7.7 7.7 0 0 0 2.3 1.4c.3.1.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.2.6.4a2.6 2.6 0 0 1-.1 1.5Z" />,
  bag: <path d="M7 7V6a5 5 0 0 1 10 0v1h3l-1 15H5L4 7Zm2 0h6V6a3 3 0 0 0-6 0Z" />,
  truck: <path d="M3 5h11v9h1.5l1.5-4h3l2 4v4h-2a2.5 2.5 0 0 1-5 0H9a2.5 2.5 0 0 1-5 0H3Zm3.5 11.5a1 1 0 1 0 1 1 1 1 0 0 0-1-1Zm11 0a1 1 0 1 0 1 1 1 1 0 0 0-1-1Z" />,
};
export const Icon = ({ d, size = 18 }: { d: ReactNode; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">{d}</svg>
);
const FIELD_ICON: Record<FieldKey, ReactNode> = { nombres: I.user, telefono: I.phone, departamento: I.map, municipio: I.pin, direccion: I.home, complemento: I.home, correo: I.mail };

function Stepper({ steps, at }: { steps: string[]; at: number }) {
  return (
    <ol className="co-steps" aria-label="Progreso">
      {steps.map((s, i) => (
        <li key={s} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
          <span className="dot">{i < at ? <Icon d={I.check} size={12} /> : i + 1}</span>
          <span className="lbl">{s}</span>
        </li>
      ))}
    </ol>
  );
}

function Totals({ q }: { q: Quote }) {
  return (
    <dl className="co-totals">
      <div><dt>Subtotal · {q.qty} {q.qty === 1 ? "unidad" : "unidades"}</dt><dd>{formatCop(q.subtotalCop)}</dd></div>
      {q.discountCop > 0 && <div className="disc"><dt>Descuento del pack</dt><dd>− {formatCop(q.discountCop)}</dd></div>}
      {(q.extrasCop ?? 0) > 0 && <div><dt>Tallas especiales</dt><dd>+ {formatCop(q.extrasCop!)}</dd></div>}
      <div className="ship"><dt>Envío</dt><dd>Gratis</dd></div>
      <div className="tot"><dt>Total</dt><dd>{formatCop(q.totalCop)}</dd></div>
    </dl>
  );
}

function useCountdown(seconds: number) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    setLeft(seconds);
    if (seconds <= 0) return;
    const end = Date.now() + seconds * 1000;
    const t = setInterval(() => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000))), 250);
    return () => clearInterval(t);
  }, [seconds]);
  return left;
}

/** Enlace personal del seguimiento por el que llegó (D-52), si lo hay. */
function storedRef(): string | undefined {
  try {
    const r = sessionStorage.getItem("lv_ref");
    return r && /^[a-z0-9]{10}$/.test(r) ? r : undefined;
  } catch {
    return undefined;
  }
}

/** La compra se cuenta una sola vez por pedido (aunque recarguen), con el total final. */
export function firePurchase(d: ThanksData) {
  const key = `lv_purchase_${d.code}`;
  try {
    if (sessionStorage.getItem(key) === "1") return;
    sessionStorage.setItem(key, "1");
  } catch {}
  pixel("Purchase", { value: totalOf(d), contentName: d.order.producto, eventId: d.eventId, orderCode: d.code });
}

/** Tarjeta de gracias (página o ventana emergente). */
export function ThanksCard({ data, brand, design, whatsapp, showWhatsapp, slug, storeUrl, storeLabel, onClose }: {
  data: ThanksData; brand: string; design: FormDesign; whatsapp: string; showWhatsapp: boolean; slug: string;
  storeUrl?: string; storeLabel?: string; onClose?: () => void;
}) {
  const t = design.thanks;
  const total = totalOf(data);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);
  const msg = t.message.replaceAll("{codigo}", data.code).replaceAll("{total}", formatCop(total)).replaceAll("{marca}", brand);
  const waText = orderWhatsappText(data.code, data.order, data.q, data.items, { upsell: data.upsell ?? null, totalCop: total });
  return (
    <div className="co-thanks">
      <div className="co-burst" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => <i key={i} style={{ ["--a" as string]: `${i * 30}deg` }} />)}
        <span className="co-check"><Icon d={I.check} size={40} /></span>
      </div>
      <h2 tabIndex={-1} ref={titleRef} style={{ outline: "none" }}>{t.title}</h2>
      <p className="co-msg">{msg}</p>
      <div className="co-receipt">
        <div className="r-head"><span>Pedido</span><strong>{data.code}</strong></div>
        <div className="r-row"><span>{data.order.producto}</span><span>{data.q.qty > 1 ? data.q.label : "1 unidad"}</span></div>
        {data.items.some((it) => it.size || it.color) && (
          <div className="r-items">{data.items.map((it, i) => <span key={i} className="chip sm">{[it.size, it.color].filter(Boolean).join(" · ")}</span>)}</div>
        )}
        {(data.q.extrasCop ?? 0) > 0 && <div className="r-row"><span>Tallas especiales</span><span>+ {formatCop(data.q.extrasCop!)}</span></div>}
        {data.upsell && <div className="r-row up"><span>+ {data.upsell.name}</span><span>{formatCop(data.upsell.cop)}</span></div>}
        <div className="r-row"><span><Icon d={I.truck} size={15} /> Entrega en</span><span>{data.order.municipio} · envío gratis</span></div>
        <div className="r-total"><span>Total a pagar al recibir</span><strong>{formatCop(total)}</strong></div>
      </div>
      {showWhatsapp && (
        <a className="co-btn wa" onClick={() => track(slug, "wa_click")} href={whatsappLink(whatsapp, waText)}>
          <Icon d={I.wa} size={22} /> {t.whatsappLabel}
        </a>
      )}
      {storeUrl && <a className="co-btn ghost" href={storeUrl} target="_blank" rel="noopener noreferrer">{storeLabel}</a>}
      {onClose ? <button type="button" className="co-link" onClick={onClose}>Volver al live</button> : <a className="co-link" href={`/v/${slug}`}>Volver al live</a>}
    </div>
  );
}

export default function OrderForm({ slug, brand, product, description, priceCop = 0, options = emptyOptions(), whatsapp, showForm, showWhatsapp, design = defaultForm(), images = [], flash, storeUrl, storeLabel, onDone }: Props) {
  // D-60: mientras el permiso del visitante esté vigente vale el precio del live; si no, el de después.
  const fxMax = flash ? flashExtraCop(flash, priceCop) : 0;
  const [ticket, setTicket] = useState<FlashTicket | null>(null);
  const [, setNow] = useState(0);
  useEffect(() => {
    if (fxMax > 0) void ensureFlash(slug).then(setTicket);
  }, [fxMax, slug]);
  useEffect(() => {
    if (!ticket || fxMax <= 0) return;
    const ms = ticket.endsAt - Date.now();
    if (ms <= 0) return;
    const t = setTimeout(() => setNow(Date.now()), Math.min(ms + 50, 2_147_000_000));
    return () => clearTimeout(t);
  }, [ticket, fxMax]);
  const fx = fxMax > 0 && !(ticket && Date.now() <= ticket.endsAt) ? fxMax : 0;
  const choices = packChoices(options, priceCop).map((c) => afterFlash(c, fx));
  const hasPick = options.tiers.length > 0 || options.sizes.length > 0 || options.colors.length > 0;
  const [qty, setQty] = useState(1);
  const [items, setItems] = useState<OrderItem[]>([{ size: "", color: "" }]);
  const q = withExtras(afterFlash(quote(options, priceCop, qty) ?? packChoices(options, priceCop)[0], fx), options, items); // + recargos por talla (D-45)
  const F = design.fields;
  const U = design.upsell;
  const steps = design.flow === "steps" && hasPick;

  // Fases: offer (solo flujo por pasos) → data → upsell → done (ventana de gracias, flujo compacto)
  const [phase, setPhase] = useState<"offer" | "data" | "upsell" | "done">(steps ? "offer" : "data");
  const stepNames = [...(steps ? ["Oferta", "Envío"] : ["Tu pedido"]), ...(U.enabled ? ["Extra"] : []), "¡Listo!"];
  const stepAt = phase === "offer" ? 0 : phase === "data" ? (steps ? 1 : 0) : phase === "upsell" ? stepNames.length - 2 : stepNames.length - 1;

  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [dpto, setDpto] = useState("");
  const requestId = useRef<string | null>(null); // también es el event_id de la conversión
  const started = useRef(false);
  const rootRef = useRef<HTMLElement>(null);
  const [placed, setPlaced] = useState<ThanksData | null>(null);
  const [upsellOffer, setUpsellOffer] = useState<{ token: string; seconds: number } | null>(null);
  const [upBusy, setUpBusy] = useState(false);
  const left = useCountdown(phase === "upsell" && U.timerMinutes > 0 ? U.timerMinutes * 60 : 0);
  const waGeneric = whatsappLink(whatsapp, `Hola, quiero información sobre: ${product}`);

  const toTop = () => setTimeout(() => rootRef.current?.closest(".sheetbody, main")?.scrollTo({ top: 0, behavior: "smooth" }), 20);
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

  function toData() {
    const e = itemsError();
    setErrors(e ? { items: e } : {});
    if (!e) {
      setPhase("data");
      toTop();
    }
  }

  function finish(d: ThanksData) {
    try {
      sessionStorage.setItem(thanksKey(slug), JSON.stringify(d));
    } catch {}
    if (design.flow === "steps" && !onDone) {
      window.location.assign(`/v/${slug}/gracias`);
    } else {
      firePurchase(d);
      setPlaced(d);
      setPhase("done");
    }
  }

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (phase === "offer") return toData(); // Enter en la oferta avanza (A-008 H-05)
    const fd = new FormData(ev.currentTarget);
    const order = normalizeOrder({ ...Object.fromEntries(fd), producto: product });
    const found: Errors = validateOrder(order, design.coverage);
    const ie = itemsError();
    if (ie) found.items = ie;
    if (fd.get("consent") !== "on") found.consent = "Debes autorizar el tratamiento de tus datos";
    setErrors(found);
    if (steps && found.items) setPhase("offer");
    if (Object.keys(found).length) {
      setTimeout(() => {
        const el = rootRef.current?.querySelector<HTMLElement>("[aria-invalid=true]");
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
        el?.focus({ preventScroll: true });
      }, 30);
      return;
    }
    requestId.current ??= newRequestId();
    setSending(true);
    setFailure(null);
    try {
      const res = await fetch("/api/solicitudes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...order, slug, requestId: requestId.current, qty: q.qty, items: hasPick ? items : [], expectedTotalCop: q.totalCop, consent: true, ref: storedRef(), flashToken: ticket?.token, policyVersion: design.policyVersion, consentHash: design.policyVersion ? undefined : textHash(design.consent.replaceAll("{marca}", brand)) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors ?? {});
        if (data.replay) requestId.current = null; // otra oferta u otros datos: será un pedido nuevo (A12-03)
        if (data.stale) setStale(true); // la oferta cambió: recargar para ver la vigente (A-009 R3-02)
        else if (steps && data.errors?.items) setPhase("offer");
        setFailure(data.message ?? "No se pudo enviar. Intenta de nuevo.");
        return;
      }
      track(slug, "form_submit");
      const sq = (data.quote as Quote) ?? q; // lo que muestra gracias y el WhatsApp es lo que guardó el servidor
      const d: ThanksData = { code: data.code, order, q: sq, items: validateItems(options, q.qty, items).items, eventId: requestId.current!, upsell: null, totalCop: sq.totalCop };
      setPlaced(d);
      if (data.upsell && U.enabled) {
        setUpsellOffer(data.upsell);
        setPhase("upsell");
        toTop();
      } else finish(d);
    } catch {
      setFailure("Sin conexión. Intenta de nuevo.");
    } finally {
      setSending(false);
    }
  }

  async function resolveUpsell(accept: boolean) {
    if (!placed || !upsellOffer || upBusy) return;
    setUpBusy(true);
    let d = placed;
    try {
      const res = await fetch("/api/solicitudes/upsell", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, token: upsellOffer.token, accept, expectedCop: U.offerCop }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.upsell) d = { ...placed, upsell: data.upsell, totalCop: data.totalCop };
    } catch {
      // Si falla, el pedido original ya está confirmado: seguimos a gracias sin el extra.
    }
    finish(d);
  }

  function field(k: FieldKey, extra: { autoComplete: string; inputMode?: "tel" | "email"; placeholder?: string }) {
    if (!F[k].show) return null;
    const err = errors[k as keyof Errors];
    return (
      <label key={k} className="co-field">
        <span className="co-lbl">{F[k].label}{(k === "complemento" || k === "correo") && !/opcional/i.test(F[k].label) ? <em> (opcional)</em> : null}</span>
        <span className={`co-input${err ? " bad" : ""}`}>
          <Icon d={FIELD_ICON[k]} />
          <input name={k} autoComplete={extra.autoComplete} inputMode={extra.inputMode} placeholder={extra.placeholder} aria-invalid={Boolean(err)} aria-describedby={err ? `err-${k}` : undefined} onFocus={touch} />
        </span>
        {err && <span className="co-err" id={`err-${k}`}>{err}</span>}
      </label>
    );
  }

  // Insignias: el primer pack «Más pedido»; el de menor precio por unidad «Mejor precio».
  const packs = choices.filter((c) => c.qty > 1);
  const best = packs.reduce<Quote | null>((b, c) => (!b || c.totalCop / c.qty < b.totalCop / b.qty ? c : b), null);
  const badge = (c: Quote) => (c.qty === packs[0]?.qty ? "🔥 Más pedido" : best && c.qty === best.qty ? "💎 Mejor precio" : null);

  const consentText = design.consent.replaceAll("{marca}", brand);
  const save = U.regularCop > U.offerCop ? U.regularCop - U.offerCop : 0;
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  const expired = U.timerMinutes > 0 && left === 0;

  return (
    <section className="co" style={designStyle(design)} ref={rootRef}>
      {phase === "done" && placed && onDone && (
        <ThanksCard data={placed} brand={brand} design={design} whatsapp={whatsapp} showWhatsapp={showWhatsapp && design.thanks.showWhatsapp} slug={slug} storeUrl={storeUrl} storeLabel={storeLabel} onClose={onDone} />
      )}
      {phase === "done" && placed && !onDone && (
        <div className="co-modal" role="dialog" aria-modal="true" aria-label={design.thanks.title}>
          <div className="co-modal-card">
            <ThanksCard data={placed} brand={brand} design={design} whatsapp={whatsapp} showWhatsapp={showWhatsapp && design.thanks.showWhatsapp} slug={slug} storeUrl={storeUrl} storeLabel={storeLabel} onClose={() => window.location.reload()} />
          </div>
        </div>
      )}

      {phase === "upsell" && placed && (
        <div className="co-upsell">
          <Stepper steps={stepNames} at={stepAt} />
          <p className="u-ok"><Icon d={I.check} size={16} /> Tu pedido <strong>{placed.code}</strong> quedó confirmado</p>
          <h2>{U.title}</h2>
          {U.timerMinutes > 0 && <div className={`u-timer${expired ? " off" : ""}`}>⏱ {expired ? "La oferta terminó" : <>Termina en <b>{mm}:{ss}</b></>}</div>}
          <div className="u-card">
            {save > 0 && <span className="u-pct">-{Math.round((save / U.regularCop) * 100)}%</span>}
            <div className="u-img">{U.imageUrl ? <img src={U.imageUrl} alt="" /> : <Icon d={I.bag} size={48} />}</div>
            <strong className="u-name">{U.productName}</strong>
            {U.description && <p className="u-desc">{U.description}</p>}
            <div className="u-price">{save > 0 && <s>{formatCop(U.regularCop)}</s>}<strong>{formatCop(U.offerCop)}</strong></div>
            <p className="u-note"><Icon d={I.truck} size={14} /> Llega en el mismo envío · pagas al recibir</p>
          </div>
          <button type="button" className="co-btn pulse" disabled={upBusy || expired} onClick={() => resolveUpsell(true)}>
            {upBusy ? "Un momento…" : <>{U.acceptLabel} <span className="b-amt">+{formatCop(U.offerCop)}</span></>}
          </button>
          <button type="button" className="co-link" disabled={upBusy} onClick={() => resolveUpsell(false)}>{expired ? "Continuar" : U.declineLabel}</button>
        </div>
      )}

      {showForm && (phase === "offer" || phase === "data") && (
        <form onSubmit={submit} noValidate>
          {(steps || U.enabled) && <Stepper steps={stepNames} at={stepAt} />}
          <header className="co-product">
            <div className="p-img">{design.productImage || images[0] ? <img src={design.productImage || images[0]} alt="" /> : <Icon d={I.bag} size={26} />}</div>
            <div className="p-txt">
              <strong>{product}</strong>
              <span>{description || "Pago contra entrega"}</span>
            </div>
            <div className="p-price">
              {q.discountCop > 0 && <s>{formatCop(q.subtotalCop)}</s>}
              <strong>{formatCop(q.totalCop)}</strong>
            </div>
          </header>

          {images.length > 1 && (steps && hasPick ? phase === "offer" : phase === "data") && (
            <div className="co-gallery" aria-label={`Fotos de ${product}`}>
              {images.map((u, i) => <img key={u} src={u} alt={`${product}, foto ${i + 1}`} loading="lazy" />)}
            </div>
          )}

          {hasPick && (
            <section className="co-block" hidden={phase !== "offer" && steps}>
              <h3 className="co-h">{design.offerTitle}</h3>
              {choices.length > 1 && (
                <div className="co-offers" role="radiogroup" aria-label="Oferta">
                  {choices.map((c) => {
                    const on = c.qty === q.qty;
                    const b = badge(c);
                    return (
                      <label key={c.qty} className={`co-offer${on ? " on" : ""}${b ? " has-badge" : ""}`}>
                        <input type="radio" name="pack" checked={on} onChange={() => pickQty(c.qty)} />
                        <span className="radio" aria-hidden="true" />
                        <span className="o-main">
                          <span className="o-name">{c.label}</span>
                          <span className="o-sub">{formatCop(Math.round(c.totalCop / c.qty))} c/u</span>
                        </span>
                        <span className="o-price">
                          <strong>{formatCop(c.totalCop)}</strong>
                          {c.discountCop > 0 && <em className="o-save">Ahorras {formatCop(c.discountCop)}</em>}
                        </span>
                        {b && <span className="o-badge">{b}</span>}
                      </label>
                    );
                  })}
                </div>
              )}
              {(options.sizes.length > 0 || options.colors.length > 0) && (
                <div className="co-units">
                  {items.slice(0, q.qty).map((it, i) => (
                    <div key={i} className="co-unit">
                      <span className="u-n">{q.qty > 1 ? `Unidad ${i + 1}` : "Tu elección"}</span>
                      {options.sizes.length > 0 && (
                        <div className="u-chips" role="radiogroup" aria-label={`Talla unidad ${i + 1}`}>
                          {options.sizes.map((s) => (
                            <button type="button" key={s} role="radio" aria-checked={it.size === s} className={`chip${it.size === s ? " on" : ""}`} onClick={() => setItem(i, "size", s)}>
                              {s}
                              {sizeExtraOf(options, s) > 0 && <small className="chip-extra">+{(sizeExtraOf(options, s) / 1000).toLocaleString("es-CO")} mil</small>}
                            </button>
                          ))}
                        </div>
                      )}
                      {options.colors.length > 0 && (
                        <select aria-label={`Color unidad ${i + 1}`} value={it.color} onChange={(e) => setItem(i, "color", e.target.value)} className={it.color ? "" : "empty"}>
                          <option value="">Color…</option>
                          {options.colors.map((c) => <option key={c}>{c}</option>)}
                        </select>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {errors.items && <span className="co-err" role="alert">{errors.items}</span>}
            </section>
          )}

          {steps && phase === "data" && (
            <button type="button" className="co-summary" onClick={() => setPhase("offer")}>
              <span className="s-ic"><Icon d={I.bag} size={16} /></span>
              <span className="s-tx"><strong>{q.label}</strong>{items.some((it) => it.size || it.color) && <small>{items.slice(0, q.qty).map((it) => [it.size, it.color].filter(Boolean).join(" ")).join(" · ")}</small>}</span>
              <span className="edit">Cambiar</span>
            </button>
          )}

          <section className="co-block" hidden={phase === "offer"}>
            <h3 className="co-h">{design.title}</h3>
            {field("nombres", { autoComplete: "name", placeholder: "Nombre y apellido" })}
            {field("telefono", { autoComplete: "tel", inputMode: "tel", placeholder: "300 123 4567" })}
            <div className="co-two">
              <label className="co-field">
                <span className="co-lbl">{F.departamento.label}</span>
                <span className={`co-input${errors.departamento ? " bad" : ""}`}>
                  <Icon d={I.map} />
                  <select name="departamento" value={dpto} onChange={(e) => setDpto(e.target.value)} aria-invalid={Boolean(errors.departamento)} aria-describedby={errors.departamento ? "err-departamento" : undefined} className={dpto ? "" : "empty"}>
                    <option value="">Elige…</option>
                    {departamentosFor(design.coverage).map((d) => <option key={d}>{d}</option>)}
                  </select>
                </span>
                {errors.departamento && <span className="co-err" id="err-departamento">{errors.departamento}</span>}
              </label>
              <label className="co-field">
                <span className="co-lbl">{F.municipio.label}</span>
                <span className={`co-input${errors.municipio ? " bad" : ""}`}>
                  <Icon d={I.pin} />
                  <select name="municipio" key={dpto} disabled={!dpto} aria-invalid={Boolean(errors.municipio)} aria-describedby={errors.municipio ? "err-municipio" : undefined}>
                    <option value="">{dpto ? "Elige…" : "—"}</option>
                    {municipioOptions(dpto, design.coverage).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </span>
                {errors.municipio && <span className="co-err" id="err-municipio">{errors.municipio}</span>}
              </label>
            </div>
            {field("direccion", { autoComplete: "street-address", placeholder: "Calle 10 # 20-30" })}
            {field("complemento", { autoComplete: "address-line2", placeholder: "Apto, barrio, referencia" })}
            {field("correo", { autoComplete: "email", inputMode: "email", placeholder: "tucorreo@ejemplo.com" })}
            <label className={`co-consent${errors.consent ? " bad" : ""}`}>
              <input type="checkbox" name="consent" aria-invalid={Boolean(errors.consent)} aria-describedby={errors.consent ? "err-consent" : undefined} />
              <span className="box" aria-hidden="true"><Icon d={I.check} size={14} /></span>
              <span className="c-tx">
                {consentText}
                {design.policyUrl && <> <a href={design.policyUrl} target="_blank" rel="noopener noreferrer">Ver política</a></>}
              </span>
            </label>
            {errors.consent && <span className="co-err" id="err-consent">{errors.consent}</span>}
          </section>

          <footer className="co-foot">
            {phase === "data" && <Totals q={q} />}
            {failure && <p className="co-err big" role="alert">{failure}</p>}
            {stale && <button type="button" className="co-btn ghost" onClick={() => window.location.reload()}>Ver la oferta actualizada</button>}
            <button type="submit" className="co-btn" disabled={sending || stale}>
              {phase === "offer" ? (
                <>{design.continueLabel.replace(/\s*[→›>]+\s*$/, "")} <span className="b-amt">{formatCop(q.totalCop)} →</span></>
              ) : sending ? (
                <span className="spin">Enviando…</span>
              ) : (
                <>{design.submitLabel} <span className="b-amt">{formatCop(q.totalCop)}</span></>
              )}
            </button>
            {design.trust && <p className="co-trust">{design.trust}</p>}
          </footer>
        </form>
      )}

      {showWhatsapp && (phase === "offer" || phase === "data") && (
        <a className="co-wa-link" onClick={() => { track(slug, "wa_click"); pixel("Contact", {}); }} href={waGeneric}>
          <Icon d={I.wa} size={16} /> ¿Dudas? Escríbenos por WhatsApp
        </a>
      )}
    </section>
  );
}
