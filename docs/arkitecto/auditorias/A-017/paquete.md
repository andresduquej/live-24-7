# A-017 · Paquete de auditoría

**Versión:** `main@73a6599` · **Diferencia:** `f40a5e6..73a6599` · **Nivel:** seguridad + integridad de datos (Ley 1581), sesión nueva, solo lectura, sin red.

## Alcance
| Parte | Archivos principales |
|---|---|
| D-67 · supresión pedida directamente a Live y reenvío a la tienda (T3) | `supabase/migrations/20261012000018_live_suppressions.sql` (+ `.down.sql`), `src/server/supabaseStore.ts` y `src/server/memoryStore.ts` (`suppressDirect`, `claimSuppressions`, `finishSuppression`, `retrySuppression`, `listSuppressions`), `src/server/storeSync.ts` (`processSuppressions`), `src/server/tienda.ts` (`postSuppression`, `tiendaHmac`), `src/app/admin/supresion/page.tsx`, `src/app/api/admin/supresion/route.ts`, `src/app/api/admin/supresion/reintentar/route.ts`, `src/components/AdminNav.tsx`, `scripts/tienda-sim.ts`, `scripts/db-local.sh` (check) |
| Correcciones de A-016 (informe anterior: `auditorias/A-016/informe-codex.md`) | `src/server/sso.ts` (`revokePrevious`), `src/app/api/integracion/sso/confirmar/route.ts`, `src/server/tienda.ts` (`getZones`, `ZONES_STALE_MAX_MS`), `scripts/db-local.sh` (`reset`, `wipe --yes`) |

## Requisitos y criterios
- `docs/arkitecto/DECISIONES.md`: D-50 (cola hacia la tienda), D-62, D-65, D-66, D-67; RESPUESTA-TIENDA-v1 A5 (supresión tienda→Live, ya existente: `src/app/api/integracion/tienda/supresion/route.ts`).
- Contrato de la tienda: `docs/integracion/tienda/RESPUESTA-5-TIENDA-v1.md` §4 (ruta, firma, respuestas).
- Ley 1581: el titular puede pedir la supresión; Live debe cumplirla en lo suyo y avisar a la tienda; minimizar lo que guarda.
- Reglas: autorización en el servidor; solo el operador ve datos personales; secretos en el entorno; migración con `down`.

## Pruebas ejecutadas (por el equipo de Live)
| Comando | Resultado |
|---|---|
| `TEST_PG_CONTAINER=live247t-pg TEST_REST_URL=http://127.0.0.1:55483 npm test` | 143/143 |
| `npx tsc --noEmit` · `npm run build` | sin errores · OK |
| `bash scripts/db-local.sh check` (ambas bases) | 30/30 denegados |
| Migración 18: sube, sube, baja, baja, sube dentro de `begin … rollback` | OK en las dos bases locales |

## Limitaciones
- Sin ejecución, red ni la tienda real (solo el simulador). Supabase real no tiene estas migraciones.
