// Datos de prueba del prototipo. Más adelante vendrán de la base de datos.
import { defaultExperience, type Experience } from "./experience.ts";
import { emptyOptions, type ProductOptions } from "./pricing.ts";

export type ScheduledComment = {
  /** Segundo del video en que aparece. */
  t: number;
  /** Nombre personalizado que muestra la marca. */
  name: string;
  text: string;
  /** true = comentario de un espectador simulado (sin etiqueta "Marca"), D-33. */
  viewer?: boolean;
};

export type Campaign = {
  slug: string;
  brand: string;
  video: { src: string; playbackId?: string; youtubeId?: string; poster?: string; startTime?: number };
  product: { name: string; priceCop: number; description: string; options: ProductOptions };
  comments: ScheduledComment[];
  whatsapp: string; // formato internacional sin "+", ej. 573001234567
  options: { form: boolean; whatsapp: boolean };
  experience: Experience;
};

const campaigns: Campaign[] = [
  {
    slug: "demo-bebes",
    brand: "Tienda Bebés (demo)",
    video: {
      // Stream público de prueba de Mux. Se reemplaza por el playbackId real.
      src: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    },
    product: {
      name: "Kit de bienvenida para bebé",
      priceCop: 99900,
      description: "Producto de ejemplo para probar el recorrido completo.",
      options: emptyOptions(),
    },
    comments: [
      { t: 2, name: "Ana", text: "¡Bienvenidos al live! 👋" },
      { t: 6, name: "Ana", text: "Hoy les muestro el kit completo" },
      { t: 12, name: "Equipo Bebés", text: "Envío contra entrega a toda Colombia" },
      { t: 20, name: "Ana", text: "Miren la calidad de la tela 😍" },
      { t: 30, name: "Equipo Bebés", text: "Toca «Visitar tienda» para pedirlo" },
    ],
    whatsapp: "570000000000",
    options: { form: true, whatsapp: true },
    experience: defaultExperience(),
  },
];

export function getCampaign(slug: string): Campaign | undefined {
  return campaigns.find((c) => c.slug === slug);
}

/** Comentarios visibles en el segundo `time` del reproductor (los últimos `max`). */
export function visibleComments(
  comments: ScheduledComment[],
  time: number,
  max = 4,
): ScheduledComment[] {
  return comments
    .filter((c) => c.t <= time)
    .sort((a, b) => a.t - b.t)
    .slice(-max);
}

export function formatCop(value: number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(value);
}
