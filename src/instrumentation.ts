// Comprobaciones al arrancar en producción: si falta configuración crítica, el servidor no inicia
// (mejor que arrancar con límites compartidos por todos o sin sal) — A-003 A3-02.
export async function register() {
  // Envío de pedidos a la tienda y consulta de estados (solo con TIENDA_URL, en el servidor Node).
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.TIENDA_URL) {
    const [{ startStoreSync }, { getStore }] = await Promise.all([import("./server/storeSync"), import("./server/store")]);
    startStoreSync(getStore);
  }
  // Seguimiento automático del chat (Botcake): corre siempre; sin Botcake marca «sin canal».
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [{ startFollowupSync }, { getStore }] = await Promise.all([import("./server/followupSync"), import("./server/store")]);
    startFollowupSync(getStore);
    const { startConversionSync } = await import("./server/conversionSync");
    startConversionSync(getStore);
    const { startDomainSync } = await import("./server/domains");
    startDomainSync(getStore); // dominios propios: verificación, activación y re-verificación (A-014)
  }
  if (process.env.NODE_ENV !== "production") return;
  // Prueba local (origen de bucle local) solo fuera de Vercel; se avisa siempre (A-004).
  // LOCAL_TEST_MODE=1: prueba en red privada (p. ej. Tailscale) sin https. Nunca aplica en Vercel.
  const loopback = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(process.env.APP_ORIGIN ?? "");
  // A-007 A7-04: solo con origen http de red privada (Tailscale 100.64/10, 10/8, 192.168/16); nunca https público.
  const privateOrigin = /^http:\/\/(100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$/.test(
    process.env.APP_ORIGIN ?? "",
  );
  const local = (loopback || (process.env.LOCAL_TEST_MODE === "1" && privateOrigin)) && !process.env.VERCEL;
  if (local) {
    console.warn("AVISO: modo de prueba local; comprobaciones de producción omitidas (APP_ORIGIN de bucle local)");
    return;
  }
  const problems: string[] = [];
  if (!["vercel", "nginx"].includes(process.env.TRUSTED_PROXY ?? "")) problems.push("TRUSTED_PROXY debe ser 'vercel' o 'nginx'");
  if (!process.env.IP_HASH_SALT) problems.push("falta IP_HASH_SALT");
  if (!process.env.APP_ORIGIN?.startsWith("https://")) problems.push("APP_ORIGIN debe ser https://…");
  if (!process.env.SUPABASE_SECRET_KEY && process.env.ALLOW_MEMORY_STORE !== "1") problems.push("falta SUPABASE_SECRET_KEY");
  if (problems.length) throw new Error("Configuración de producción incompleta: " + problems.join("; "));
}
