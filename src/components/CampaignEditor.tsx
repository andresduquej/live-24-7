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
import type { Imported } from "@/lib/catalog";
import { INTENT_LABEL } from "@/lib/chatIntent";
import { DIVIPOLA, normalizeCoverage } from "@/lib/order";
import { FIELD_KEYS, FONTS, FONT_LABEL, OPTIONAL_FIELDS, TEMPLATES, TEMPLATE_KEYS, type Experience, type TemplateKey } from "@/lib/experience";
import { formatSizes, formatSkus, formatTiers, parseSizes, parseSkus, parseTiers, splitList, validateOptions } from "@/lib/pricing";

const STATUS_LABEL = { draft: "Borrador", published: "Publicada", paused: "Pausada" } as const;

/** lockBrand: editor de una marca (entró desde la tienda, A8): la marca no se cambia aquí. */
export default function CampaignEditor({
  initial,
  lockBrand = false,
  storeZones,
}: {
  initial: CampaignDraft;
  lockBrand?: boolean;
  /** P-49: zonas sin envío de la tienda (solo lectura). undefined = marca sin integrar; null = la tienda no respondió. */
  storeZones?: string[] | null;
}) {
  const [d, setD] = useState<CampaignDraft>(initial);
  const [commentsText, setCommentsText] = useState(formatComments(initial.comments));
  // Variantes y paquetes como texto editable; se convierten al guardar.
  const [sizesText, setSizesText] = useState(formatSizes(initial.product.options));
  const [colorsText, setColorsText] = useState(initial.product.options.colors.join(", "));
  const [tiersText, setTiersText] = useState(formatTiers(initial.product.options.tiers));
  const [skusText, setSkusText] = useState(Object.keys(initial.product.options.skus ?? {}).length ? formatSkus(initial.product.options) : "");
  const [errors, setErrors] = useState<DraftErrors>({});
  const [lineErrors, setLineErrors] = useState<string[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // Catálogo de la tienda (N2): solo marcas conectadas.
  const [catalog, setCatalog] = useState<{ productoId: string; nombre: string; importado: Imported }[] | null>(null);
  const [catalogMsg, setCatalogMsg] = useState<{ ok: boolean; text: string; warnings?: string[] } | null>(null);
  const loadCatalog = async () => {
    setCatalogMsg({ ok: true, text: "Consultando la tienda…" });
    try {
      const r = await fetch(`/api/admin/catalogo?marca=${encodeURIComponent(d.brand.id ?? "")}`);
      const j = await r.json();
      if (!r.ok) return setCatalogMsg({ ok: false, text: j.message ?? "No se pudo leer el catálogo" });
      setCatalog(j.productos);
      setCatalogMsg(j.productos.length ? null : { ok: false, text: "La tienda no tiene productos con «Disponible en el live» encendido" });
    } catch {
      setCatalogMsg({ ok: false, text: "La tienda no respondió. Intenta de nuevo." });
    }
  };
  const applyImport = (im: Imported) => {
    setD((x) => {
      const e = structuredClone(x.experience);
      if (im.image && !e.showcase.images.length) e.showcase.images = [im.image];
      if (im.upsell)
        e.form.upsell = { ...e.form.upsell, enabled: true, productName: im.upsell.nombre, sku: im.upsell.sku, regularCop: im.upsell.precio, offerCop: im.upsell.precioOferta, imageUrl: im.upsell.imagen ?? e.form.upsell.imageUrl };
      return { ...x, product: { ...x.product, name: im.name, priceCop: im.priceCop }, experience: e };
    });
    setSizesText(formatSizes(im.options));
    setColorsText(im.options.colors.join(", "));
    setTiersText(formatTiers(im.options.tiers));
    setSkusText(formatSkus(im.options));
    setCatalogMsg({ ok: true, text: `Importado «${im.name}» de la tienda${im.upsell ? " con su upsell" : ""}. Revisa y guarda.`, warnings: im.warnings });
  };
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
  // Plantilla: carga sus colores, fuente y redondeo; después se pueden cambiar uno a uno.
  const applyTemplate = (k: TemplateKey) =>
    setD((v) => {
      const t = TEMPLATES[k];
      const form = { ...v.experience.form, template: k, font: t.font, radius: t.radius, colors: { ...t.colors } };
      return { ...v, experience: { ...v.experience, form } };
    });
  const pesos = (path: string, label: string, value: number) => (
    <label>
      {label}
      <input inputMode="numeric" value={value ? value.toLocaleString("es-CO") : ""} placeholder="0"
        onChange={(e) => setExp(path, Number(e.target.value.replace(/\D/g, "").slice(0, 8)) || 0)} />
    </label>
  );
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
    const sz = parseSizes(sizesText);
    const sk = parseSkus(skusText);
    const options = { sizes: sz.sizes, sizeExtra: sz.sizeExtra, colors: splitList(colorsText), tiers: tiers.tiers, skus: sk.skus };
    const draft = { ...d, product: { ...d.product, options }, comments: parsed.comments };
    const optErr = validateOptions(options, d.product.priceCop);
    if (optErr || tiers.errors.length || sz.errors.length || sk.errors.length) {
      setErrors({ productOptions: optErr ?? tiers.errors[0] ?? sz.errors[0] ?? sk.errors[0] });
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
          <input value={d.brand.name} readOnly={lockBrand} onChange={(e) => setBrand("name", e.target.value)} />
          {err("brandName")}
        </label>
        <label>
          WhatsApp (57 + celular)
          <input inputMode="tel" placeholder="573001234567" value={d.brand.whatsapp} readOnly={lockBrand} onChange={(e) => setBrand("whatsapp", e.target.value.replace(/\D/g, ""))} />
          {err("brandWhatsapp")}
        </label>
      </fieldset>

      <fieldset>
        <legend>Producto</legend>
        {d.brand.id && (
          <div className="catalog">
            <button type="button" className="cta small ghost" onClick={loadCatalog}>⇣ Importar de la tienda</button>
            <small className="hint">Trae nombre, precio, tallas, colores, SKU, paquetes y upsell tal como están en la tienda (la tienda manda en el precio).</small>
            {catalog && catalog.length > 0 && (
              <ul className="catalog-list">
                {catalog.map((p) => (
                  <li key={p.productoId}>
                    <span>
                      <strong>{p.nombre}</strong> · {formatCop(p.importado.priceCop)}
                      {p.importado.options.sizes.length > 0 && <small> · {p.importado.options.sizes.length} tallas</small>}
                      {p.importado.upsell && <small> · upsell: {p.importado.upsell.nombre}</small>}
                    </span>
                    <button type="button" className="link" onClick={() => applyImport(p.importado)}>Usar este</button>
                  </li>
                ))}
              </ul>
            )}
            {catalogMsg && (
              <div className={catalogMsg.ok ? "ok" : "err"} role="status">
                {catalogMsg.text}
                {catalogMsg.warnings && catalogMsg.warnings.length > 0 && (
                  <ul>{catalogMsg.warnings.map((w) => <li key={w}>⚠️ {w}</li>)}</ul>
                )}
              </div>
            )}
          </div>
        )}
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
          Tallas <small>(separadas por coma; «XXL +5000» = esa talla cuesta $5.000 más por unidad)</small>
          <input value={sizesText} onChange={(e) => setSizesText(e.target.value)} placeholder="S, M, L, XL, XXL +5000, XXXL +8000" />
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
        <details className="skus" open={Boolean(skusText)}>
          <summary>SKU de la tienda <small>(solo marcas que venden por la tienda)</small></summary>
          <button
            type="button"
            className="link"
            onClick={() => {
              const sz = parseSizes(sizesText);
              const current = parseSkus(skusText).skus;
              setSkusText(formatSkus({ sizes: sz.sizes, colors: splitList(colorsText), tiers: [], skus: current }));
            }}
          >
            Llenar la lista con las tallas y colores
          </button>
          <textarea rows={6} value={skusText} onChange={(e) => setSkusText(e.target.value)} placeholder={"S | Negro = CAM-TF-S-NEG\nXXL | Mandarina = CAM-TF-XXL-MAN"} spellCheck={false} />
          <small className="hint">Una línea por talla y color: «talla | color = SKU». Si la marca está conectada a la tienda, la campaña no se publica mientras falte alguno.</small>
          {err("productSkus")}
        </details>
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
        <legend>Vitrina del producto</legend>
        <label>
          Fotos del producto <small>Una dirección https por línea (máx. 6). La primera sale en la tarjeta del live; todas, en el pedido.</small>
          <textarea rows={3} value={x.showcase.images.join("\n")} placeholder="https://…/foto-1.jpg" onChange={(e) => setExp("showcase.images", e.target.value.split("\n").map((u) => u.trim()).filter(Boolean))} />
        </label>
        {err("showcase")}
        <div className="colors">
          <label>
            Precio antes (COP) <small>0 = no mostrar. Solo si fue un precio real.</small>
            <input type="number" min={0} step={100} value={x.showcase.compareAtCop || ""} placeholder="0" onChange={(e) => setExp("showcase.compareAtCop", Math.max(0, Math.round(Number(e.target.value) || 0)))} />
          </label>
          <label>
            Etiqueta
            <input value={x.showcase.badge} maxLength={30} onChange={(e) => setExp("showcase.badge", e.target.value)} />
          </label>
        </div>
        {chk("Tarjeta del producto fijada sobre el live (como TikTok Live)", "showcase.card", x.showcase.card)}
        {x.showcase.card && (
          <div className="colors">
            <label>
              Aparece en el segundo
              <input type="number" min={0} max={3600} value={x.showcase.cardAt} onChange={(e) => setExp("showcase.cardAt", Math.max(0, Math.round(Number(e.target.value) || 0)))} />
            </label>
            <label>
              Texto del botón
              <input value={x.showcase.buyLabel} maxLength={16} onChange={(e) => setExp("showcase.buyLabel", e.target.value)} />
            </label>
          </div>
        )}
        {chk("Oferta con cuenta regresiva (en la tarjeta)", "flash.enabled", x.flash.enabled)}
        {x.flash.enabled && (
          <>
            <div className="colors">
              <label>
                Empieza en el segundo
                <input type="number" min={0} max={3600} value={x.flash.startAt} onChange={(e) => setExp("flash.startAt", Math.max(0, Math.round(Number(e.target.value) || 0)))} />
              </label>
              <label>
                Dura (minutos)
                <input type="number" min={1} max={120} value={x.flash.minutes} onChange={(e) => setExp("flash.minutes", Math.min(120, Math.max(1, Math.round(Number(e.target.value) || 1))))} />
              </label>
            </div>
            {txt("Texto", "flash.text", x.flash.text)}
            <p className="hint"><strong>Al llegar a cero</strong></p>
            <div className="flowpick">
              {([["reinicia", "Vuelve a empezar", "El precio no cambia; la cuenta arranca de nuevo"], ["precio", "Sube el precio", "El precio del live solo vale mientras corre la cuenta"]] as const).map(([k, t, sub]) => (
                <button type="button" key={k} className={`flowopt${x.flash.mode === k ? " on" : ""}`} onClick={() => setExp("flash.mode", k)}>
                  <strong>{t}</strong>
                  <span>{sub}</span>
                </button>
              ))}
            </div>
            {x.flash.mode === "precio" && (
              <>
                <div className="colors">
                  <label>
                    Precio por unidad después (COP) <small>Hoy en el live: {formatCop(d.product.priceCop || 0)}</small>
                    <input type="number" min={0} step={100} value={x.flash.afterPriceCop || ""} placeholder="Ej. 29900" onChange={(e) => setExp("flash.afterPriceCop", Math.max(0, Math.round(Number(e.target.value) || 0)))} />
                  </label>
                  <label>
                    Texto al terminar
                    <input value={x.flash.endedText} maxLength={40} onChange={(e) => setExp("flash.endedText", e.target.value)} />
                  </label>
                </div>
                {x.flash.afterPriceCop > 0 && d.product.priceCop > 0 && (
                  <p className="hint">
                    Al terminar, cada unidad sube {formatCop(Math.max(0, x.flash.afterPriceCop - d.product.priceCop))} (también en los packs). Cada visitante tiene su propia cuenta; el servidor la hace cumplir.
                  </p>
                )}
                {err("flash")}
              </>
            )}
            {x.flash.mode === "reinicia" && <p className="hint">Cada visitante ve su propia cuenta desde que llega a ese segundo; al llegar a cero vuelve a empezar. El precio no cambia.</p>}
          </>
        )}
      </fieldset>

      <fieldset>
        <legend>Experiencia del live</legend>
        {txt("Nombre de quien ve", "viewerName", x.viewerName, { hint: "El # se cambia por un número al azar: «Usuario 347»" })}
        {txt("Quién saluda", "hostName", x.hostName, { placeholder: d.brand.name || "Nombre de la marca", hint: "Vacío = nombre de la marca" })}
        {txt("Saludo automático", "greeting", x.greeting, { hint: "{usuario} = nombre de quien entra. Vacío = sin saludo" })}
        {chk("Mostrar contador de personas viendo", "audience.enabled", x.audience.enabled)}
        {x.audience.enabled && (
          <div className="colors">
            <label>
              Mínimo
              <input type="number" min={1} max={100000} value={x.audience.min} onChange={(e) => setExp("audience.min", Math.round(Number(e.target.value)))} />
            </label>
            <label>
              Máximo
              <input type="number" min={1} max={100000} value={x.audience.max} onChange={(e) => setExp("audience.max", Math.round(Number(e.target.value)))} />
            </label>
          </div>
        )}
        {x.audience.enabled && <p className="hint">Cada visitante ve un número al azar dentro del rango, que sube y baja poco a poco.</p>}
        {err("audience")}
        {chk("Corazones: botón ❤ abajo a la derecha (y doble toque sobre el video)", "hearts.enabled", x.hearts.enabled)}
        {x.hearts.enabled && chk("Simular corazones de otras personas", "hearts.simulate", x.hearts.simulate)}
        {chk("Botón de WhatsApp en la barra del live (entre el chat y el corazón)", "waButton.enabled", x.waButton.enabled)}
        {x.waButton.enabled && (
          <>
            {txt("Número de WhatsApp", "waButton.phone", x.waButton.phone, { placeholder: "Vacío = el WhatsApp de la marca", errKey: "waButton" })}
            <label>
              Mensaje que llega escrito <small>{"{producto}"} y {"{marca}"} se reemplazan solos</small>
              <textarea rows={2} value={x.waButton.message} onChange={(e) => setExp("waButton.message", e.target.value)} />
            </label>
          </>
        )}
        {chk("Seguimiento desde el chat: si alguien deja su WhatsApp, pedir autorización y escribirle después (Botcake)", "followUp.enabled", x.followUp.enabled)}
        {x.followUp.enabled && (
          <div className="subbox">
            {txt("Pregunta en el live", "followUp.ask", x.followUp.ask, { hint: "{telefono} = el número que escribió (oculto en parte)" })}
            <label>
              Autorización (Ley 1581) <small>Debe incluir {"{marca}"} y la palabra WhatsApp, y que la persona confirme que el número es suyo</small>
              <textarea rows={3} value={x.followUp.consent} onChange={(e) => setExp("followUp.consent", e.target.value)} />
            </label>
            {err("followUp")}
            {txt("Respuesta de la tienda al aceptar", "followUp.reply", x.followUp.reply, { hint: "{usuario} = nombre del visitante" })}
            <label>
              Escribirle a los: {x.followUp.delayMinutes} min
              <input type="range" min={0} max={240} step={5} value={x.followUp.delayMinutes} onChange={(e) => setExp("followUp.delayMinutes", Number(e.target.value))} />
              <small className="hint">Si compra antes, no se le escribe (como un carrito abandonado).</small>
            </label>
            <label>
              ID del flujo de Botcake (general)
              <input inputMode="numeric" value={x.followUp.flowId || ""} placeholder="Ej.: 123456" onChange={(e) => setExp("followUp.flowId", Number(e.target.value.replace(/\D/g, "").slice(0, 12)) || 0)} />
            </label>
            <details>
              <summary>Un flujo distinto según lo que escribió (opcional)</summary>
              {(["compra", "precio", "talla", "envio", "pago", "contacto"] as const).map((k) => (
                <label key={k}>
                  {INTENT_LABEL[k]}
                  <input inputMode="numeric" value={x.followUp.flows[k] || ""} placeholder="Vacío = el general"
                    onChange={(e) => setExp(`followUp.flows.${k}`, Number(e.target.value.replace(/\D/g, "").slice(0, 12)) || 0)} />
                </label>
              ))}
            </details>
            <p className="hint">
              El texto del WhatsApp es la plantilla aprobada dentro del flujo de Botcake. Variables que enviamos: {"{{link}}"} (su enlace
              personal a esta campaña), {"{{producto}}"}, {"{{marca}}"}. Ejemplo: «¡Hola! Estuviste en el live de {"{{marca}}"} 💕 Tu oferta
              de {"{{producto}}"} sigue disponible aquí: {"{{link}}"}»
            </p>
          </div>
        )}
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
        <p className="hint"><strong>Flujo</strong></p>
        <div className="flowpick">
          {([["steps", "Por pasos", "Oferta → Datos → Extra → Página de gracias"], ["compact", "Compacto", "Oferta y datos juntos → Extra → Gracias en ventana"]] as const).map(([k, t, sub]) => (
            <button type="button" key={k} className={`flowopt${x.form.flow === k ? " on" : ""}`} onClick={() => setExp("form.flow", k)}>
              <strong>{t}</strong>
              <span>{sub}</span>
            </button>
          ))}
        </div>
        <p className="hint"><strong>Plantilla</strong> · al elegirla se cargan sus colores; luego puedes cambiarlos</p>
        <div className="tplpick">
          {TEMPLATE_KEYS.map((k) => {
            const t = TEMPLATES[k];
            return (
              <button type="button" key={k} className={`tplopt${x.form.template === k ? " on" : ""}`} onClick={() => applyTemplate(k)}
                style={{ background: t.colors.background, color: t.colors.text, borderRadius: Math.min(t.radius, 16) }}>
                <span className="tplbtn" style={{ background: t.colors.primary, color: t.colors.primaryText, borderRadius: t.radius / 2 }}>Pedir</span>
                <span className="tpldot" style={{ background: t.colors.accent }} />
                {t.label}
              </button>
            );
          })}
        </div>
        <label>
          Fuente
          <select value={x.form.font} onChange={(e) => setExp("form.font", e.target.value)}>
            {FONTS.map((f) => <option key={f} value={f}>{FONT_LABEL[f]}</option>)}
          </select>
        </label>
        <div className="colors">
          {([["primary", "Botones"], ["primaryText", "Texto de botones"], ["background", "Fondo"], ["text", "Texto"], ["accent", "Insignias / ofertas"]] as const).map(([k, l]) => (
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
        {txt("Foto del producto (URL https)", "form.productImage", x.form.productImage, { placeholder: "https://…/foto.jpg", errKey: "productImage" })}
        {txt("Sellos de confianza bajo el botón", "form.trust", x.form.trust, { hint: "Déjalo vacío para no mostrarlos" })}
        <p className="hint"><strong>Upsell de 1 clic</strong> · aparece después de confirmar; si lo acepta se suma al mismo pedido</p>
        {chk("Activar upsell", "form.upsell.enabled", x.form.upsell.enabled)}
        {x.form.upsell.enabled && (
          <>
            {txt("Título", "form.upsell.title", x.form.upsell.title)}
            {txt("Producto", "form.upsell.productName", x.form.upsell.productName, { placeholder: "Collar a juego" })}
            {txt("SKU en la tienda", "form.upsell.sku", x.form.upsell.sku, { placeholder: "COLLAR-CONCHAS", hint: "Solo si la marca vende por la tienda" })}
            {txt("Descripción", "form.upsell.description", x.form.upsell.description)}
            {txt("Foto (URL https)", "form.upsell.imageUrl", x.form.upsell.imageUrl, { placeholder: "https://…", errKey: "upsellImage" })}
            <div className="colors">
              {pesos("form.upsell.regularCop", "Precio normal (tachado)", x.form.upsell.regularCop)}
              {pesos("form.upsell.offerCop", "Precio de oferta", x.form.upsell.offerCop)}
            </div>
            {txt("Botón aceptar", "form.upsell.acceptLabel", x.form.upsell.acceptLabel)}
            {txt("Botón rechazar", "form.upsell.declineLabel", x.form.upsell.declineLabel)}
            <label>
              Cuenta regresiva: {x.form.upsell.timerMinutes ? `${x.form.upsell.timerMinutes} min` : "sin cuenta regresiva"}
              <input type="range" min={0} max={15} value={x.form.upsell.timerMinutes} onChange={(e) => setExp("form.upsell.timerMinutes", Number(e.target.value))} />
            </label>
            {err("upsell")}
          </>
        )}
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
        <legend>Zonas de envío</legend>
        <p className="hint">
          Lo que apagues <strong>no aparece en el formulario</strong>. Ej.: si no envías a San Andrés, apágalo y nadie podrá elegirlo.
          {x.form.coverage.excluded.length > 0 && <> · <button type="button" className="linkbtn" onClick={() => setExp("form.coverage", { excluded: [] })}>Habilitar todo</button></>}
        </p>
        {storeZones !== undefined && (
          <div className="hint storezones" role="note">
            🏬{" "}
            {storeZones === null ? (
              "La tienda no respondió: por ahora el formulario solo quita las zonas que apagues aquí."
            ) : storeZones.length === 0 ? (
              "La tienda envía a todo el país."
            ) : storeZones.length > 12 ? (
              <details>
                <summary>La tienda no envía a {storeZones.length} zonas (ver cuáles). Tampoco aparecen en el formulario; se cambian en la tienda.</summary>
                {storeZones.join(" · ")}
              </details>
            ) : (
              <>
                La tienda no envía a: <strong>{storeZones.join(" · ")}</strong>. Esas zonas tampoco aparecen en el formulario; se cambian en la tienda.
              </>
            )}
          </div>
        )}
        {err("coverage")}
        <CoverageEditor value={x.form.coverage.excluded} onChange={(ex) => setExp("form.coverage", normalizeCoverage({ excluded: ex }))} />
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

/** Zonas de envío (D-55): interruptor por departamento y, al desplegarlo, por municipio. */
function CoverageEditor({ value, onChange }: { value: string[]; onChange: (excluded: string[]) => void }) {
  const [q, setQ] = useState("");
  const ex = new Set(value);
  const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const hit = (t: string) => norm(t).includes(norm(q));
  const deps = Object.keys(DIVIPOLA).filter((d) => !q || hit(d) || DIVIPOLA[d].some(hit));
  const toggleDep = (d: string) => {
    const rest = value.filter((k) => k !== d && !k.startsWith(d + "|"));
    const anyOn = !ex.has(d) && DIVIPOLA[d].some((m) => !ex.has(`${d}|${m}`));
    onChange(anyOn ? [...rest, d] : rest);
  };
  const toggleMun = (d: string, m: string) => {
    const k = `${d}|${m}`;
    if (ex.has(d)) return onChange([...value.filter((v) => v !== d), ...DIVIPOLA[d].filter((x) => x !== m).map((x) => `${d}|${x}`)]);
    onChange(ex.has(k) ? value.filter((v) => v !== k) : [...value, k]);
  };
  const offDeps = Object.keys(DIVIPOLA).filter((d) => ex.has(d)).length;
  const offMuns = value.filter((k) => k.includes("|")).length;
  return (
    <div className="cov">
      <div className="covbar">
        <input type="search" placeholder="Buscar departamento o municipio…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className={`covsum${offDeps || offMuns ? " some" : ""}`}>
          {offDeps || offMuns ? `Sin envío: ${offDeps} departamentos · ${offMuns} municipios` : "✓ Envías a todo el país"}
        </span>
      </div>
      <div className="covlist">
        {deps.map((d) => {
          const muns = DIVIPOLA[d];
          const off = ex.has(d) ? muns.length : muns.filter((m) => ex.has(`${d}|${m}`)).length;
          const on = off < muns.length;
          return (
            <details key={d + (q ? "?" : "")} className={`covdep${on ? "" : " off"}`} open={Boolean(q) && !hit(d)}>
              <summary>
                <button type="button" role="switch" aria-checked={on} aria-label={`Envíos a ${d}`} className={`sw${on ? " on" : ""}`}
                  onClick={(e) => { e.preventDefault(); toggleDep(d); }}><i /></button>
                <span className="covname">{d}</span>
                <span className="covcount">{off === 0 ? `${muns.length} municipios` : on ? `${muns.length - off} de ${muns.length}` : "Sin envíos"}</span>
              </summary>
              <div className="covmuns">
                {muns.filter((m) => !q || hit(d) || hit(m)).map((m) => {
                  const mon = !ex.has(d) && !ex.has(`${d}|${m}`);
                  return (
                    <label key={m} className={`covmun${mon ? "" : " off"}`}>
                      <input type="checkbox" checked={mon} onChange={() => toggleMun(d, m)} /> {m}
                    </label>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
