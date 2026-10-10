// Límite de envíos por IP. En memoria: sirve para el prototipo en un solo servidor.
// En producción se moverá a la base de datos (P-13).
const hits = new Map<string, number[]>();

export function allow(key: string, max = 5, windowMs = 10 * 60_000, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) hits.clear(); // evita crecer sin límite
  return true;
}
