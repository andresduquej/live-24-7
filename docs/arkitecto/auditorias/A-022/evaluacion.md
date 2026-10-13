# A-022 · Evaluación — ronda 1

**Auditor:** Codex independiente, solo lectura. Informe íntegro: `scratch/audit-a022/informe.md`.
**Versión auditada inicialmente:** `d554288..12e77c9`.

| Hallazgo | Estado | Evidencia / decisión |
|---|---|---|
| A22-01 | ✅ corregido en esta ronda | `20261012000025_a022.sql` añade `suppress_subject_affected`, que devuelve el conjunto exacto de códigos modificados; las funciones públicas encolan ese conjunto y ya no comparan `suppressed_at = now()`. Prueba roja: dos supresiones en una misma transacción mezclaban pedidos. Verde: A22-01 y A22-01 de carrera. |
| A22-02 | ⏳ pendiente | `memoryStore` aún calcula los hermanos antes de suprimir. Requiere paridad explícita. |
| A22-03 | ⏳ pendiente | `esquema-quitar.sql` aún no detecta funciones, tipos, dominios ni secuencias ajenas. |
| A22-04 | ⏳ pendiente | El orden de borrado no es un grafo topológico completo. |
| A22-05 | ⏳ pendiente | Faltan ACL completas, RLS, políticas, secuencias y permisos de `authenticated`/`PUBLIC`. |
| A22-06 | ⏳ pendiente | La comprobación `default` + `DOCKER_HOST` no prueba toda la identidad del daemon. |
| A22-07 | ✅ corregido en esta ronda | `limpiar-base-pruebas.sh` exige `TEST_REST_URL=http://127.0.0.1:55483`, Docker local, publicación 55482 y no cierra arriendos vigentes. Prueba verde con URL externa. |
| A22-08 | ✅ corregido en esta ronda | La costura renombra/restaura `suppress_subject_affected`, usa `IF EXISTS` y deja la función real restaurada. Prueba A21-01 verde: 1/1. La suite se serializa porque la base aislada es compartida. |
| A22-09 | ⏳ pendiente | Faltan pruebas de conjunto exacto en correo, duplicados, vuelo, marca desconectada y memoria. |
| A22-10 | ⏳ pendiente | Debe documentarse/verificarse el ejecutor transaccional real de migraciones. |

## Verificación de esta ronda
- Respaldo antes de aplicar la migración 25 a las bases locales: `backup-a022-20261012-1915.dump`, 510459 bytes.
- Respaldo de `live247` antes de aplicar la migración 25: `backup-live247-a022-20261012-1918.dump`, 139470 bytes.
- `tsc --noEmit -p .`: 0 errores.
- `bash scripts/esquema-real.sh`: ✅ con 25 migraciones, 15 tablas, 36 funciones e inventario de 352 objetos igual a `live247`.
- Pruebas específicas: A22-07, A21-01 y A22-01: 3/3.
- Permisos: `anon` no ejecuta `suppress_subject_affected`; `service_role` sí.
- Suite completa aislada concurrente: 184/185 por 1 HTTP 404 intermitente de PostgREST en A19-03. La misma suite serializada con `--test-concurrency=1`: **185/185**. El fallo se reproduce solo con varios archivos tocando la misma base/PostgREST en paralelo; `npm test` queda serializado.

## Bloqueo externo
Supabase real `oahyvniyugkdqupuqdih` sigue respondiendo PGRST205 para `brands`, `orders` y `store_outbox`; Andrés debe ejecutar `supabase/esquema-completo.sql` en el SQL Editor con su inicio de GitHub.

**Auditoría independiente r2:** lanzada sobre la copia limpia `scratch/audit-a022-r2`; pendiente de informe.
