import type { NextConfig } from "next";

const MUX = "https://*.mux.com";
const YT_SCRIPT = "https://www.youtube.com https://s.ytimg.com"; // API del reproductor (D-32)
const YT_FRAME = "https://www.youtube-nocookie.com https://www.youtube.com";
const TEST_STREAMS = "https://test-streams.mux.dev"; // solo la campaña de demostración

// Política de contenido: solo recursos propios y de Mux. 'unsafe-inline' en scripts es necesario
// para los scripts de arranque de Next sin nonces; no se permite eval ni orígenes externos de código.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${YT_SCRIPT}`,
  // https: la tienda / enlaces configurados por campaña se abren en la hoja inferior (D-34).
  `frame-src ${YT_FRAME} https:`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${MUX} https://i.ytimg.com`,
  `media-src 'self' blob: ${MUX} ${TEST_STREAMS}`,
  `connect-src 'self' ${MUX} ${TEST_STREAMS}`,
  "worker-src 'self' blob:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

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
      // El panel y sus datos nunca se guardan en caché ni los indexan buscadores.
      { source: "/admin/:path*", headers: [{ key: "Cache-Control", value: "no-store" }, { key: "X-Robots-Tag", value: "noindex" }] },
    ];
  },
};

export default config;
