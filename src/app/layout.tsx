import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./checkout.css";

export const metadata: Metadata = { title: "Live 24-7" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#000000" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO">
      <head>
        {/* Conexión anticipada al CDN de video para arrancar antes. */}
        <link rel="preconnect" href="https://stream.mux.com" crossOrigin="" />
        <link rel="preconnect" href="https://image.mux.com" />
      </head>
      <body>{children}</body>
    </html>
  );
}
