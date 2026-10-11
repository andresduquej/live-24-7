import type { Campaign } from "../lib/campaigns.ts";
import type { StoredCampaign } from "./types.ts";

/** Solo lo que el navegador necesita: sin ids internos. */
export function toPublic(c: StoredCampaign): Campaign {
  return {
    slug: c.slug,
    brand: c.brand,
    video: c.video,
    product: c.product,
    comments: c.comments,
    whatsapp: c.whatsapp,
    options: c.options,
    experience: c.experience,
  };
}
