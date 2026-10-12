# A-018 · Paquete de auditoría

**Versión:** `main` (commit de este paquete) · **Diferencia:** `73a6599..daa640b` · **Nivel:** seguridad + integridad de datos (Ley 1581). Sesión nueva, solo lectura, sin red.

## Alcance
| Parte | Archivos principales |
|---|---|
| D-68 · supresión por correo (P-29) | `supabase/migrations/20261012000019_suppress_email.sql` (+ `.down.sql`): `suppress_email` y `suppress_subject` redefinida (cuenta el chat borrado por correo). `src/server/supabaseStore.ts` / `memoryStore.ts` (`suppressEmail`), `src/app/api/admin/supresion/route.ts` (campo `correo`), `src/app/admin/supresion/page.tsx` |
| D-69 · correcciones de A-017 (informe: `auditorias/A-017/informe-codex.md`) | `supabase/migrations/20261012000020_suppressions_a017.sql` (+ `.down.sql`): un solo titular en `suppress_signed`, unión de duplicados, sin `subject_hash`, índice activo, `suppress_direct` reabre la fallida, `suppression_retry`, `suppress_email` sin hash. `supabase/migrations/20261012000018_live_suppressions.down.sql` (guarda). `src/app/api/integracion/tienda/supresion/route.ts`, `src/server/tienda.ts` (`postSuppression`), `src/server/storeSync.ts` (`processSuppressions`), `src/server/memoryStore.ts` |
| R6 §2 de la tienda | `src/server/sso.ts` (`ssoPage`: `Referrer-Policy: same-origin`) |
| P-35 | `src/lib/experience.ts` (texto por defecto de la autorización del pedido) |

## Requisitos y criterios
- `docs/arkitecto/DECISIONES.md`: D-50, D-65 a D-70.
- Contratos de la tienda (`docs/integracion/tienda/`):
  - `RESPUESTA-5-TIENDA-v1.md` §4: supresión Live → tienda; `202 { ok, solicitud, estado: "pendiente", plazo }`.
  - «Alto al cruce» de la -5 y `RESPUESTA-6-TIENDA-v1.md`.
- Ley 1581:
  - la supresión pedida por el titular se cumple en Live y se avisa a la tienda;
  - se guarda lo mínimo: tras el reenvío no queda el dato ni un hash.
- Reglas del proyecto:
  - autorización en el servidor; solo el operador ve datos personales;
  - toda migración tiene `down` y un down no pierde trabajo pendiente sin confirmación.

## Pruebas ejecutadas (por el equipo de Live)
| Comando | Resultado |
|---|---|
| `TEST_PG_CONTAINER=live247t-pg TEST_REST_URL=http://127.0.0.1:55483 npm test` | 154/154 |
| `npx tsc --noEmit` · `npm run build` | sin errores · OK |
| `bash scripts/db-local.sh check` (las dos bases) | 30/30 denegados |
| Permisos de `suppress_email`, `suppress_direct` y `suppress_signed` | `anon` y `authenticated`: no · `service_role`: sí |
| Migraciones 19 y 20: sube, sube, baja, baja, sube dentro de `begin … rollback` | OK en las dos bases locales |
| Unión de duplicados (una pendiente con 3 registros y una fallida con 2) | queda 1 fila pendiente con 5 |
| Guarda del down de la 18 | con una fila pendiente: error; con `live247.allow_suppressions_down = on`: baja |
| HTTP: `a17-http` · `t3-http` · `p29-http` · `sso-http` | 5/5 · 14/14 · 13/13 · 25/25 |

## Limitaciones
No hay ejecución, red, tienda real ni Supabase real. Supabase real no tiene las migraciones 18 a 20.
