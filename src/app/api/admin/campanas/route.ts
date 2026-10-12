import { NextResponse } from "next/server";
import { parseYouTubeId, validateDraft, CAMPAIGN_STATUSES, type CampaignDraft } from "@/lib/campaignDraft";
import { checkYouTubeEmbed } from "@/server/youtube";
import { normalizeExperience, validateExperience } from "@/lib/experience";
import { missingSkus, normalizeOptions } from "@/lib/pricing";
import { guardCampaignMutation } from "@/server/adminGuard";
import { getStore, readBody } from "@/server/store";
import { InvalidDataError, NotFoundError, SlugTakenError } from "@/server/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId = (v: string) => UUID.test(v) || (getStore().kind === "memory" && /^mem-[a-z0-9-]+$/.test(v));
class BadIdError extends Error {}
/** Ausente → undefined (crear). Presente pero no válido → error (A-004: antes creaba una campaña nueva). */
const optId = (v: unknown) => {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v === "string" && validId(v)) return v;
  throw new BadIdError("id no válido");
};
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : NaN);

/** Reconstruye el borrador campo a campo: nada del cliente pasa sin tipar. */
function toDraft(b: Record<string, unknown>): CampaignDraft {
  const brand = (b.brand ?? {}) as Record<string, unknown>;
  const product = (b.product ?? {}) as Record<string, unknown>;
  const comments = Array.isArray(b.comments) ? b.comments.slice(0, 301) : [];
  return {
    id: optId(b.id),
    brand: { id: optId(brand.id), name: str(brand.name, 80), whatsapp: str(brand.whatsapp, 12).replace(/\D/g, "") },
    product: {
      id: optId(product.id),
      name: str(product.name, 120),
      description: str(product.description, 2001),
      priceCop: int(product.priceCop),
      active: product.active !== false,
      // unitCop 0: no descarta paquetes caros, para que validateDraft los avise en vez de borrarlos.
      options: normalizeOptions(product.options, 0),
    },
    slug: str(b.slug, 61),
    internalName: str(b.internalName, 121),
    muxPlaybackId: str(b.muxPlaybackId, 81).trim(),
    videoSrc: str(b.videoSrc, 500).trim(),
    youtubeId: parseYouTubeId(str(b.youtubeId, 200)),
    posterUrl: str(b.posterUrl, 500).trim(),
    startSeconds: int(b.startSeconds),
    showForm: b.showForm !== false,
    showWhatsapp: b.showWhatsapp !== false,
    status: (CAMPAIGN_STATUSES as readonly string[]).includes(String(b.status)) ? (b.status as CampaignDraft["status"]) : "draft",
    comments: comments.map((c) => {
      const o = (c ?? {}) as Record<string, unknown>;
      const base = { t: int(o.t), name: str(o.name, 40).trim(), text: str(o.text, 200).trim() };
      return o.viewer === true ? { ...base, viewer: true } : base;
    }),
    experience: normalizeExperience(b.experience),
  };
}

export async function POST(req: Request) {
  const g = await guardCampaignMutation(req);
  if ("denied" in g) return g.denied;
  const raw = await readBody(req, 64_000);
  if (raw === null) return NextResponse.json({ message: "Demasiado grande" }, { status: 413 });
  let draft: CampaignDraft;
  let rawExperience: unknown;
  try {
    const body = JSON.parse(raw);
    rawExperience = body?.experience;
    draft = toDraft(body);
  } catch {
    // JSON roto o id no válido
    return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });
  }
  // Editor de una marca (A8): solo campañas y productos de SU marca; la marca (nombre, WhatsApp) no se cambia aquí.
  if (g.role !== "admin") {
    const brandId = g.role.brandId;
    try {
      const b = await getStore().brandInfo(brandId);
      if (!b) return NextResponse.json({ message: "No autorizado" }, { status: 401 });
      if (draft.id) {
        const cur = await getStore().getCampaignDraft(draft.id);
        if (!cur || cur.brand.id !== brandId) return NextResponse.json({ message: "La campaña, marca o producto ya no existe" }, { status: 404 });
        if (draft.product.id && draft.product.id !== cur.product.id) return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });
      } else if (draft.product.id) return NextResponse.json({ message: "Solicitud no válida" }, { status: 400 });
      draft = { ...draft, brand: { id: b.id, name: b.name, whatsapp: b.whatsapp } };
    } catch {
      return NextResponse.json({ message: "No se pudo guardar. Intenta de nuevo." }, { status: 503 });
    }
  }
  // Las URLs mal escritas se vacían al normalizar: se avisan sobre lo que escribió el operador.
  const errors = { ...validateExperience(rawExperience), ...validateDraft(draft) };
  if (Object.keys(errors).length) return NextResponse.json({ message: "Revisa los campos marcados", errors }, { status: 422 });
  // YouTube: el video debe permitir la inserción en otros sitios, si no la página quedaría en negro (D-32).
  if (draft.youtubeId) {
    const yt = await checkYouTubeEmbed(draft.youtubeId);
    if (yt !== "ok" && yt !== "unknown") {
      const msg =
        yt === "embed_disabled"
          ? "En YouTube Studio → Detalles → Mostrar más, activa «Permitir incorporación» (sección Licencia)"
          : "El video no existe o es privado (usa Público o No listado)";
      return NextResponse.json({ message: msg, errors: { youtubeId: msg } }, { status: 422 });
    }
  }
  if (draft.status === "published" && draft.experience.flash.enabled && draft.experience.flash.mode === "precio" && draft.experience.flash.afterPriceCop <= draft.product.priceCop) {
    const msg = "Cuenta regresiva: el precio de después debe ser mayor que el precio del live";
    return NextResponse.json({ message: msg, errors: { flash: msg } }, { status: 422 });
  }
  // Marca integrada con la tienda: no se publica sin SKU para cada talla/color y para el upsell (contrato §7).
  if (draft.status === "published" && draft.brand.id) {
    try {
      const integrated = (await getStore().integratedBrands()).some((b) => b.id === draft.brand.id);
      // Oferta con cuenta regresiva que sube el precio (D-60): el precio de después debe ser mayor; con la tienda
      // integrada aún no (la tienda calcula el total con sus propios precios: daría 409).
      const fl = draft.experience.flash;
      if (fl.enabled && fl.mode === "precio") {
        const msg = integrated ? "Esta marca vende por la tienda: la cuenta regresiva que sube el precio aún no está disponible (usa «Vuelve a empezar»)" : null;
        if (msg) return NextResponse.json({ message: msg, errors: { flash: msg } }, { status: 422 });
      }
      if (integrated) {
        const missing = missingSkus(draft.product.options);
        const upsellMissing = draft.experience.form.upsell.enabled && !draft.experience.form.upsell.sku;
        if (missing.length || upsellMissing) {
          const msg = missing.length
            ? `Esta marca vende por la tienda: falta el SKU de ${missing.slice(0, 3).map((k) => k.split("|").filter(Boolean).join(" · ") || "el producto").join(", ")}${missing.length > 3 ? ` y ${missing.length - 3} más` : ""}`
            : "Esta marca vende por la tienda: falta el SKU del producto del upsell";
          return NextResponse.json({ message: msg, errors: { productSkus: msg } }, { status: 422 });
        }
      }
    } catch {
      return NextResponse.json({ message: "No se pudo comprobar la integración con la tienda. Intenta de nuevo." }, { status: 503 });
    }
  }
  try {
    const id = await getStore().saveCampaign(draft);
    return NextResponse.json({ id }, { status: draft.id ? 200 : 201 });
  } catch (err) {
    if (err instanceof SlugTakenError) {
      return NextResponse.json({ message: "Ese enlace ya está en uso", errors: { slug: "Ese enlace ya está en uso" } }, { status: 409 });
    }
    if (err instanceof NotFoundError || err instanceof InvalidDataError) console.warn("campañas (dato rechazado):", err.message);
    if (err instanceof NotFoundError) return NextResponse.json({ message: "La campaña, marca o producto ya no existe" }, { status: 404 });
    if (err instanceof InvalidDataError) return NextResponse.json({ message: "Datos no válidos para guardar" }, { status: 422 });
    console.error("campañas:", err instanceof Error ? err.message : "error");
    return NextResponse.json({ message: "No se pudo guardar. Intenta de nuevo." }, { status: 503 });
  }
}
