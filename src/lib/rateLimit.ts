// Límites en memoria por propósito (login, eventos…). Cada propósito tiene su propio mapa:
// llenar uno no puede vaciar otro (A-001 H-02). Al llenarse se descarta lo más antiguo, nunca todo.
const buckets = new Map<string, Map<string, number[]>>();
const MAX_KEYS = 10_000;

export function allow(key: string, max = 5, windowMs = 10 * 60_000, now = Date.now()): boolean {
  const sep = key.indexOf(":");
  const purpose = sep > 0 ? key.slice(0, sep) : "default";
  let hits = buckets.get(purpose);
  if (!hits) buckets.set(purpose, (hits = new Map()));

  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  const ok = recent.length < max;
  if (ok) recent.push(now);
  hits.delete(key); // reinsertar = más reciente al final (orden de inserción del Map)
  hits.set(key, recent);
  while (hits.size > MAX_KEYS) {
    const oldest = hits.keys().next().value as string;
    hits.delete(oldest);
  }
  return ok;
}

/** Solo para pruebas. */
export function _resetLimits() {
  buckets.clear();
}
