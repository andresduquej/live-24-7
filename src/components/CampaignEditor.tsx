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

const STATUS_LABEL = { draft: "Borrador", published: "Publicada", paused: "Pausada" } as const;

export default function CampaignEditor({ initial }: { initial: CampaignDraft }) {
  const [d, setD] = useState<CampaignDraft>(initial);
  const [commentsText, setCommentsText] = useState(formatComments(initial.comments));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [lineErrors, setLineErrors] = useState<string[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.id));
  const isNew = !d.id;

  const set = <K extends keyof CampaignDraft>(k: K, v: CampaignDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setBrand = (k: keyof CampaignDraft["brand"], v: string) => setD((x) => ({ ...x, brand: { ...x.brand, [k]: v } }));
  const setProduct = <K extends keyof CampaignDraft["product"]>(k: K, v: CampaignDraft["product"][K]) =>
    setD((x) => ({ ...x, product: { ...x.product, [k]: v } }));

  async function save() {
    const parsed = parseComments(commentsText);
    setLineErrors(parsed.errors);
    const draft = { ...d, comments: parsed.comments };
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
            onChange={(e) => setProduct("priceCop", Number(e.target.value.replace(/\D/g, "")) || 0)}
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
        <legend>Comentarios de la marca</legend>
        <p className="hint">Uno por línea: <code>0:12 Ana: ¡Bienvenidos!</code>. Se muestran con la etiqueta «Marca».</p>
        <textarea rows={8} value={commentsText} onChange={(e) => setCommentsText(e.target.value)} spellCheck={false} />
        {lineErrors.map((l) => <span key={l} className="err">{l}</span>)}
        {err("comments")}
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
