import type { NextConfig } from "next";

const MUX = "https://*.mux.com";
const YT_SCRIPT = "https://www.youtube.com https://s.ytimg.com"; // API del reproductor (D-32)
const YT_FRAME = "https://www.youtube-nocookie.com https://www.youtube.com";
const TEST_STREAMS = "https://test-streams.mux.dev"; // solo la campaña de demostración

// Política de contenido: solo recursos propios y de Mux. 'unsafe-inline' en scripts es necesario
// para los scripts de arranque de Next sin nonces; no se permite eval ni orígenes externos de código.
// Píxeles de Meta, TikTok y Google: solo en las páginas públicas de venta (/v, /t), nunca en /admin.
const PX_SCRIPT = "https://connect.facebook.net https://analytics.tiktok.com https://www.googletagmanager.com";
const PX_CONNECT = "https://www.facebook.com https://connect.facebook.net https://analytics.tiktok.com https://*.tiktok.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://www.google.com https://googleads.g.doubleclick.net";
const PX_IMG = "https://www.facebook.com https://analytics.tiktok.com https://www.google-analytics.com https://www.googletagmanager.com https://www.google.com https://www.google.com.co https://googleads.g.doubleclick.net";
const cspParts = (frameSrc: string, px = false) => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${YT_SCRIPT}${px ? " " + PX_SCRIPT : ""}`,
  `frame-src ${frameSrc}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${MUX} https://i.ytimg.com${px ? " " + PX_IMG : ""}`,
  `media-src 'self' blob: ${MUX} ${TEST_STREAMS}`,
  `connect-src 'self' ${MUX} ${TEST_STREAMS}${px ? " " + PX_CONNECT : ""}`,
  "worker-src 'self' blob:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
];
const csp = cspParts(YT_FRAME).join("; ");
// Solo la página del live puede enmarcar páginas https externas (tienda / enlaces de la campaña, D-34);
// el panel y el resto del sitio no (A-008 H-04). Next aplica la última cabecera que coincide.
const cspLive = cspParts(`${YT_FRAME} https:`, true).join("; ");
const cspStore = cspParts(`${YT_FRAME} https://www.googletagmanager.com`, true).join("; ");

const security = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1"
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
    : []),
];

const config: NextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: __dirname,
  async headers() {
    return [
      { source: "/:path*", headers: security },
      { source: "/v/:path*", headers: [{ key: "Content-Security-Policy", value: cspLive }] },
      { source: "/t/:path*", headers: [{ key: "Content-Security-Policy", value: cspStore }] },
      // El panel y sus datos nunca se guardan en caché ni los indexan buscadores.
      { source: "/admin/:path*", headers: [{ key: "Cache-Control", value: "no-store" }, { key: "X-Robots-Tag", value: "noindex" }] },
    ];
  },
};

export default config;
