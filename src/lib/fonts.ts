// Tipografías del formulario (FormDesign.font). next/font las descarga al compilar y las sirve desde
// el propio dominio: el navegador del comprador no llama a Google (CSP font-src 'self', privacidad).
// Solo se descarga el archivo de la fuente que use la campaña.
import { Inter, Montserrat, Nunito, Playfair_Display, Poppins } from "next/font/google";
import type { FontKey } from "./experience";

const inter = Inter({ subsets: ["latin"], display: "swap" });
const poppins = Poppins({ subsets: ["latin"], weight: ["400", "600", "800"], display: "swap" });
const montserrat = Montserrat({ subsets: ["latin"], display: "swap" });
const nunito = Nunito({ subsets: ["latin"], display: "swap" });
const playfair = Playfair_Display({ subsets: ["latin"], display: "swap" });

export function fontFamily(key: FontKey): string | undefined {
  switch (key) {
    case "inter": return inter.style.fontFamily;
    case "poppins": return poppins.style.fontFamily;
    case "montserrat": return montserrat.style.fontFamily;
    case "nunito": return nunito.style.fontFamily;
    case "playfair": return playfair.style.fontFamily;
    default: return undefined;
  }
}
