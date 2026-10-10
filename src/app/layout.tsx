import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Live 24-7" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#000000" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO">
      <head>
        {/* Conexión anticipada al CDN de video para arrancar antes. */}
        <link rel="preconnect" href="https://stream.mux.com" crossOrigin="" />
        <link rel="preconnect" href="https://test-streams.mux.dev" crossOrigin="" />
      </head>
      <body>{children}</body>
    </html>
  );
}
