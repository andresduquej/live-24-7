// Comprobaciones al arrancar en producción: si falta configuración crítica, el servidor no inicia
// (mejor que arrancar con límites compartidos por todos o sin sal) — A-003 A3-02.
export function register() {
  if (process.env.NODE_ENV !== "production" || process.env.ALLOW_MEMORY_STORE === "1") return;
  // Ejecución de prueba en la propia máquina (sin proxy delante): origen de bucle local.
  if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(process.env.APP_ORIGIN ?? "")) return;
  const problems: string[] = [];
  if (!["vercel", "nginx"].includes(process.env.TRUSTED_PROXY ?? "")) problems.push("TRUSTED_PROXY debe ser 'vercel' o 'nginx'");
  if (!process.env.IP_HASH_SALT) problems.push("falta IP_HASH_SALT");
  if (!process.env.APP_ORIGIN?.startsWith("https://")) problems.push("APP_ORIGIN debe ser https://…");
  if (!process.env.SUPABASE_SECRET_KEY) problems.push("falta SUPABASE_SECRET_KEY");
  if (problems.length) throw new Error("Configuración de producción incompleta: " + problems.join("; "));
}
