"use client";
// Hoja que sube desde abajo (estilo WhatsApp Flows / TikTok): el video sigue detrás.
import { useEffect, useRef, type ReactNode } from "react";

export default function Sheet(props: { title: string; onClose: () => void; children: ReactNode; tall?: boolean; aside?: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="sheetwrap">
      <button type="button" className="sheetbg" aria-label="Cerrar" onClick={props.onClose} />
      <div className={`sheet${props.tall ? " tall" : ""}`} role="dialog" aria-modal="true" aria-label={props.title} tabIndex={-1} ref={panel}>
        <div className="sheethead">
          <span className="grab" aria-hidden="true" />
          <strong>{props.title}</strong>
          {props.aside}
          <button type="button" className="sheetx" onClick={props.onClose} aria-label="Cerrar">✕</button>
        </div>
        <div className="sheetbody">{props.children}</div>
      </div>
    </div>
  );
}
