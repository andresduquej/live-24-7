// Variables CSS del diseño del formulario (colores, redondeo y fuente). Módulo compartido:
// lo usan las páginas de servidor (tienda, gracias) y los componentes de cliente.
import type { CSSProperties } from "react";
import type { FormDesign } from "./experience";
import { fontFamily } from "./fonts";

export function designStyle(d: FormDesign): CSSProperties {
  return {
    ["--lv-primary" as string]: d.colors.primary,
    ["--lv-primary-text" as string]: d.colors.primaryText,
    ["--lv-bg" as string]: d.colors.background,
    ["--lv-text" as string]: d.colors.text,
    ["--lv-accent" as string]: d.colors.accent,
    ["--lv-radius" as string]: `${d.radius}px`,
    fontFamily: fontFamily(d.font),
  };
}
