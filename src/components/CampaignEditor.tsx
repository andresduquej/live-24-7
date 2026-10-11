"use client";

import { useState } from "react";
import {
  formatComments,
  parseYouTubeId,
  parseComments,
  slugify,
  validateDraft,
  type CampaignDraft,
  type DraftErrors,
} from "@/lib/campaignDraft";
import { formatCop } from "@/lib/campaigns";
import { FIELD_KEYS, FONTS, FONT_LABEL, OPTIONAL_FIELDS, type Experience } from "@/lib/experience";
import { formatTiers, parseTiers, splitList, validateOptions } from "@/lib/pricing";

const STATUS_LABEL = { draft: "Borrador", published: "Publicada", paused: "Pausada" } as const;

export default function CampaignEditor({ initial }: { initial: CampaignDraft }) {
  const [d, setD] = useState<CampaignDraft>(initial);
  const [commentsText, setCommentsText] = useState(formatComments(initial.comments));
  // Variantes y paquetes como texto editable; se convierten al guardar.
  const [sizesText, setSizesText] = useState(initial.product.options.sizes.join(", "));
  const [colorsText, setColorsText] = useState(initial.product.options.colors.join(", "));
  const [tiersText, setTiersText] = useState(formatTiers(initial.product.options.tiers));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [lineErrors, setLineErrors] = useState<string[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.id));
  const isNew = !d.id;

  const set = <K extends keyof CampaignDraft>(k: K, v: CampaignDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setBrand = (k: keyof CampaignDraft["brand"], v: string) => setD((x) => ({ ...x, brand: { ...x.brand, [k]: v } }));
  // Experiencia del live: actualiza una ruta ("joins.enabled", "end.notify.ask"…).
  const setExp = (path: string, v: unknown) =>
    setD((x) => {
      const e = structuredClone(x.experience) as unknown as Record<string, unknown>;
      const keys = path.split(".");
      let o = e;
      for (const k of keys.slice(0, -1)) o = o[k] as Record<string, unknown>;
      o[keys[keys.length - 1]] = v;
      return { ...x, experience: e as unknown as Experience };
    });
  const x = d.experience;
  const txt = (label: string, path: string, value: string, opts: { hint?: string; errKey?: string; placeholder?: string } = {}) => (
    <label>
      {label}
      <input value={value} placeholder={opts.placeholder} onChange={(e) => setExp(path, e.target.value)} />
      {opts.hint && <small className="hint">{opts.hint}</small>}
      {opts.errKey && err(opts.errKey)}
    </label>
  );
  const chk = (label: string, path: string, value: boolean) => (
    <label className="check">
      <input type="checkbox" checked={value} onChange={(e) => setExp(path, e.target.checked)} />
      {label}
    </label>
  );
  const setProduct = <K extends keyof CampaignDraft["product"]>(k: K, v: CampaignDraft["product"][K]) =>
    setD((x) => ({ ...x, product: { ...x.product, [k]: v } }));

  async function save() {
    const parsed = parseComments(commentsText);
    const tiers = parseTiers(tiersText);
    setLineErrors([...parsed.errors, ...tiers.errors]);
    const options = { sizes: splitList(sizesText), colors: splitList(colorsText), tiers: tiers.tiers };
    const draft = { ...d, product: { ...d.product, options }, comments: parsed.comments };
    const optErr = validateOptions(options, d.product.priceCop);
    if (optErr || tiers.errors.length) {
      setErrors({ productOptions: optErr ?? tiers.errors[0] });
      setMessage({ ok: false, text: "Revisa los paquetes del producto." });
      return;
    }
    const found = validateDraft(draft);
    setErrors(found);
    if (parsed.errors.length || Object.keys(found).length) {
      setMessage({ ok: false, text: "Revisa los campos marcados." });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/campanas", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrors(data.errors ?? {});
        setMessage({ ok: false, text: data.message ?? "No se pudo guardar." });
        return;
      }
      if (isNew) {
        window.location.assign(`/admin/campanas/${data.id}?ok=1`);
        return;
      }
      setD(draft);
      setMessage({ ok: true, text: "Guardado." });
    } catch {
      setMessage({ ok: false, text: "Sin conexión. Intenta de nuevo." });
    } finally {
      setSaving(false);
    }
  }

  const err = (k: string) => (errors[k] ? <span className="err">{errors[k]}</span> : null);

  return (
    <div className="form editor">
      <fieldset>
        <legend>Campaña</legend>
        <label>
          Nombre interno
          <input
            value={d.internalName}
            onChange={(e) => {
              set("internalName", e.target.value);
              if (!slugTouched) set("slug", slugify(e.target.value));
            }}
          />
          {err("internalName")}
        </label>
        <label>
          Enlace: /v/<strong>{d.slug || "…"}</strong>
          <input
            value={d.slug}
            onChange={(e) => {
              setSlugTouched(true);
              set("slug", slugify(e.target.value));
            }}
          />
          {err("slug")}
        </label>
        <label>
          Estado
          <select value={d.status} onChange={(e) => set("status", e.target.value as CampaignDraft["status"])}>
            {Object.entries(STATUS_LABEL).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
          {err("status")}
        </label>
      </fieldset>

      <fieldset>
        <legend>Marca</legend>
        {!isNew && <p className="hint">Los cambios de marca y producto se aplican a todas las campañas que los usan. Los pedidos ya hechos conservan su precio.</p>}
        <label>
          Nombre
          <input value={d.brand.name} onChange={(e) => setBrand("name", e.target.value)} />
          {err("brandName")}
        </label>
        <label>
          WhatsApp (57 + celular)
          <input inputMode="tel" placeholder="573001234567" value={d.brand.whatsapp} onChange={(e) => setBrand("whatsapp", e.target.value.replace(/\D/g, ""))} />
          {err("brandWhatsapp")}
        </label>
      </fieldset>

      <fieldset>
        <legend>Producto</legend>
        <label>
          Nombre
          <input value={d.product.name} onChange={(e) => setProduct("name", e.target.value)} />
          {err("productName")}
        </label>
        <label>
          Precio (COP) {d.product.priceCop > 0 && <small>· {formatCop(d.product.priceCop)}</small>}
          <input
            inputMode="numeric"
            value={d.product.priceCop || ""}
            // "59.900,50" → 59900: se ignora la parte decimal (A-009 R3-04)
            onChange={(e) => setProduct("priceCop", Number(e.target.value.split(",")[0].replace(/\D/g, "")) || 0)}
          />
          {err("productPrice")}
        </label>
        <label>
          Descripción
          <textarea rows={3} value={d.product.description} onChange={(e) => setProduct("description", e.target.value)} />
          {err("productDescription")}
        </label>
        <label className="check">
          <input type="checkbox" checked={d.product.active} onChange={(e) => setProduct("active", e.target.checked)} />
          Producto disponible
        </label>
        <label>
          Tallas <small>(separadas por coma; vacío = sin tallas)</small>
          <input value={sizesText} onChange={(e) => setSizesText(e.target.value)} placeholder="SM, LXL" />
        </label>
        <label>
          Colores <small>(separados por coma; vacío = sin colores)</small>
          <input value={colorsText} onChange={(e) => setColorsText(e.target.value)} placeholder="Negro, Blanco, Mandarina, Vinotinto" />
        </label>
        <label>
          Paquetes <small>(uno por línea: cantidad = precio total nombre)</small>
          <textarea rows={3} value={tiersText} onChange={(e) => setTiersText(e.target.value)} placeholder={"3 = 60000 Pack x3\n6 = 108000 Pack x6 (negocio)"} spellCheck={false} />
          <small className="hint">El comprador elige el paquete y la talla y el color de cada unidad. El descuento se calcula solo.</small>
          {err("productOptions")}
        </label>
      </fieldset>

      <fieldset>
        <legend>Video</legend>
        <label>
          Playback ID de Mux
          <input value={d.muxPlaybackId} onChange={(e) => set("muxPlaybackId", e.target.value.trim())} placeholder="lo da scripts/subir-video.mjs" />
          {err("muxPlaybackId")}
        </label>
        <label>
          o video de YouTube (enlace o ID)
          <input value={d.youtubeId} onChange={(e) => set("youtubeId", parseYouTubeId(e.target.value))} placeholder="https://youtu.be/…" />
          <small className="hint">Público o No listado, con «Permitir incorporación» activado (Studio → Detalles → Licencia).</small>
          {err("youtubeId")}
        </label>
        <label>
          o URL HLS (solo pruebas)
          <input value={d.videoSrc} onChange={(e) => set("videoSrc", e.target.value.trim())} placeholder="https://stream.mux.com/….m3u8" />
          {err("videoSrc")}
        </label>
        <label>
          Portada (opcional, https://)
          <input value={d.posterUrl} onChange={(e) => set("posterUrl", e.target.value.trim())} />
          {err("posterUrl")}
        </label>
        <label>
          Empezar en el segundo
          <input inputMode="numeric" value={d.startSeconds} onChange={(e) => set("startSeconds", Number(e.target.value.replace(/\D/g, "")) || 0)} />
          {err("startSeconds")}
        </label>
      </fieldset>

      <fieldset>
        <legend>Al final: tienda</legend>
        <label className="check">
          <input type="checkbox" checked={d.showForm} onChange={(e) => set("showForm", e.target.checked)} />
          Formulario de pedido (contra entrega)
        </label>
        <label className="check">
          <input type="checkbox" checked={d.showWhatsapp} onChange={(e) => set("showWhatsapp", e.target.checked)} />
          Botón de WhatsApp
        </label>
        {err("showForm")}
      </fieldset>

      <fieldset>
        <legend>Comentarios programados</legend>
        <p className="hint">
          Uno por línea. Marca: <code>0:12 Ana: ¡Bienvenidos!</code> (sale con la etiqueta «Marca»). Espectador:
          <code>0:20 @Usuario #: ¿hay talla XL?</code> (el <code>@</code> lo marca como espectador y el <code>#</code> se cambia por un número).
        </p>
        <textarea rows={8} value={commentsText} onChange={(e) => setCommentsText(e.target.value)} spellCheck={false} />
        {lineErrors.map((l) => <span key={l} className="err">{l}</span>)}
        {err("comments")}
      </fieldset>


      <fieldset>
        <legend>Experiencia del live</legend>
        {txt("Nombre de quien ve", "viewerName", x.viewerName, { hint: "El # se cambia por un número al azar: «Usuario 347»" })}
        {txt("Quién saluda", "hostName", x.hostName, { placeholder: d.brand.name || "Nombre de la marca", hint: "Vacío = nombre de la marca" })}
        {txt("Saludo automático", "greeting", x.greeting, { hint: "{usuario} = nombre de quien entra. Vacío = sin saludo" })}
        {chk("Simular personas entrando al live", "joins.enabled", x.joins.enabled)}
        {x.joins.enabled && (
          <>
            <label>
              Cada cuántos segundos entra alguien (promedio)
              <input type="number" min={3} max={120} value={x.joins.everySec} onChange={(e) => setExp("joins.everySec", Number(e.target.value))} />
            </label>
            {txt("Texto de entrada", "joins.text", x.joins.text, { hint: "Ej.: «{usuario} se unió»" })}
            {chk("La tienda saluda a cada persona que entra", "joins.greet", x.joins.greet)}
          </>
        )}
        {chk("Caja para escribir comentarios", "chat.enabled", x.chat.enabled)}
        {chk("Mostrar etiqueta «Repetición»", "replayBadge", x.replayBadge)}
        <p className="hint">⚠️ Las entradas y los comentarios de espectadores simulados son decisión de la marca (D-33, riesgo SIC asumido).</p>
      </fieldset>

      <fieldset>
        <legend>Botón principal (abajo a la izquierda)</legend>
        {txt("Texto del botón", "cta.label", x.cta.label)}
        <label>
          Al tocarlo abre
          <select value={x.cta.action} onChange={(e) => setExp("cta.action", e.target.value)}>
            <option value="form">Formulario de pedido (por pasos)</option>
            <option value="url">Una página (enlace)</option>
            <option value="whatsapp">WhatsApp de la marca</option>
          </select>
        </label>
        {x.cta.action === "url" && txt("Enlace", "cta.url", x.cta.url, { placeholder: "https://…", errKey: "ctaUrl" })}
      </fieldset>

      <fieldset>
        <legend>Pantalla final del live</legend>
        {txt("Título", "end.title", x.end.title)}
        {txt("Botón volver a ver", "end.replayLabel", x.end.replayLabel)}
        {txt("Botón tienda: texto", "end.storeLabel", x.end.storeLabel)}
        {txt("Botón tienda: enlace", "end.storeUrl", x.end.storeUrl, { placeholder: "https://…", hint: "Vacío = el botón no aparece", errKey: "storeUrl" })}
        {txt("Botón visítanos: texto", "end.visitLabel", x.end.visitLabel)}
        {txt("Botón visítanos: enlace", "end.visitUrl", x.end.visitUrl, { placeholder: "https://maps… o Instagram", hint: "Vacío = el botón no aparece", errKey: "visitUrl" })}
        {chk("Botón «Avísame» (correo / WhatsApp para remarketing)", "end.notify.enabled", x.end.notify.enabled)}
        {x.end.notify.enabled && (
          <>
            {txt("Texto del botón", "end.notify.label", x.end.notify.label)}
            <label>
              Pedir
              <select value={x.end.notify.ask} onChange={(e) => setExp("end.notify.ask", e.target.value)}>
                <option value="both">WhatsApp o correo</option>
                <option value="whatsapp">Solo WhatsApp</option>
                <option value="email">Solo correo</option>
              </select>
            </label>
            <label>
              Texto de autorización (Ley 1581)
              <textarea rows={3} value={x.end.notify.consent} onChange={(e) => setExp("end.notify.consent", e.target.value)} />
            </label>
          </>
        )}
      </fieldset>

      <fieldset>
        <legend>Formulario de pedido</legend>
        <label>
          Diseño
          <select value={x.form.layout} onChange={(e) => setExp("form.layout", e.target.value)}>
            <option value="two">Dos pasos: 1) la oferta 2) los datos</option>
            <option value="one">Un solo paso: oferta y datos abajo</option>
          </select>
        </label>
        <label>
          Fuente
          <select value={x.form.font} onChange={(e) => setExp("form.font", e.target.value)}>
            {FONTS.map((f) => <option key={f} value={f}>{FONT_LABEL[f]}</option>)}
          </select>
        </label>
        <div className="colors">
          {([["primary", "Botones"], ["primaryText", "Texto de botones"], ["background", "Fondo"], ["text", "Texto"]] as const).map(([k, l]) => (
            <label key={k} className="color">
              <input type="color" value={x.form.colors[k]} onChange={(e) => setExp(`form.colors.${k}`, e.target.value)} />
              {l}
            </label>
          ))}
        </div>
        {err("formColors")}
        <label>
          Redondeo de botones y campos: {x.form.radius}px
          <input type="range" min={0} max={28} value={x.form.radius} onChange={(e) => setExp("form.radius", Number(e.target.value))} />
        </label>
        {txt("Título de la oferta", "form.offerTitle", x.form.offerTitle)}
        {txt("Título de los datos", "form.title", x.form.title)}
        {txt("Botón continuar", "form.continueLabel", x.form.continueLabel)}
        {txt("Botón confirmar", "form.submitLabel", x.form.submitLabel, { hint: "Al lado se muestra el total" })}
        <p className="hint"><strong>Campos</strong> (etiqueta · los de dirección y contacto son obligatorios para contra entrega)</p>
        {FIELD_KEYS.map((k) => (
          <div key={k} className="fieldrow">
            <input value={x.form.fields[k].label} onChange={(e) => setExp(`form.fields.${k}.label`, e.target.value)} aria-label={`Etiqueta ${k}`} />
            {OPTIONAL_FIELDS.includes(k) && (
              <label className="check">
                <input type="checkbox" checked={x.form.fields[k].show} onChange={(e) => setExp(`form.fields.${k}.show`, e.target.checked)} />
                Mostrar
              </label>
            )}
          </div>
        ))}
        <label>
          Autorización de datos (Ley 1581) <small>{"{marca}"} = nombre de la marca</small>
          <textarea rows={3} value={x.form.consent} onChange={(e) => setExp("form.consent", e.target.value)} />
        </label>
        {txt("Enlace a la política de datos", "form.policyUrl", x.form.policyUrl, { placeholder: "https://…", errKey: "policyUrl" })}
        <p className="hint"><strong>Página de gracias</strong> · {"{codigo}"}, {"{total}"} y {"{marca}"} se reemplazan solos</p>
        {txt("Título", "form.thanks.title", x.form.thanks.title)}
        <label>
          Mensaje
          <textarea rows={2} value={x.form.thanks.message} onChange={(e) => setExp("form.thanks.message", e.target.value)} />
        </label>
        {chk("Botón para enviar el pedido por WhatsApp", "form.thanks.showWhatsapp", x.form.thanks.showWhatsapp)}
        {x.form.thanks.showWhatsapp && txt("Texto del botón", "form.thanks.whatsappLabel", x.form.thanks.whatsappLabel)}
      </fieldset>

      <fieldset>
        <legend>Píxeles y conversiones</legend>
        <p className="hint">Se registran: vista del producto, inicio del pedido, contacto, «Avísame» y compra con su valor. Los usuarios simulados nunca cuentan.</p>
        {txt("Meta (Facebook / Instagram): ID del píxel", "pixels.meta", x.pixels.meta, { placeholder: "123456789012345" })}
        {txt("TikTok: código del píxel", "pixels.tiktok", x.pixels.tiktok, { placeholder: "C1A2B3C4D5E6F7G8H9I0" })}
        {txt("Google Analytics 4: ID de medición", "pixels.ga4", x.pixels.ga4, { placeholder: "G-XXXXXXXXXX" })}
        {txt("Google Ads: conversión de compra", "pixels.adsConversion", x.pixels.adsConversion, { placeholder: "AW-123456789/AbCdEfGh" })}
        {err("pixels")}
        <p className="hint">La API de conversiones (envío desde el servidor) se activa sola cuando el token de ese píxel está en la configuración del servidor. Los tokens nunca se escriben aquí.</p>
      </fieldset>

      {message && <p className={message.ok ? "ok" : "err"} role="status">{message.text}</p>}
      <div className="actions">
        <button className="cta" type="button" onClick={save} disabled={saving}>
          {saving ? "Guardando…" : isNew ? "Crear campaña" : "Guardar cambios"}
        </button>
        {!isNew && d.status === "published" && (
          <a className="link" href={`/v/${d.slug}`} target="_blank" rel="noopener">Ver en vivo ↗</a>
        )}
      </div>
    </div>
  );
}
