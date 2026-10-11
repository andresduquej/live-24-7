"use client";
// Si algo falla en el navegador, el comprador ve una salida útil en vez de una página rota (A-008 H-03).
export default function LiveError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="live" style={{ alignItems: "center", justifyContent: "center", gap: 16, padding: 24, textAlign: "center" }}>
      <p>No pudimos cargar el live.</p>
      <button type="button" className="cta" onClick={reset}>Reintentar</button>
    </main>
  );
}
