# A-020 · Paquete de auditoría

**Versión:** `main` (commit de este paquete) · **Diferencia:** `d6e0c6f..f7561c5` (solo `src`, `supabase`, `tests`) · **Nivel:** seguridad + integridad de datos (Ley 1581) + concurrencia. Sesión nueva, solo lectura, sin red.

## Alcance
| Parte | Archivos principales |
|---|---|
| D-73 · correcciones de A-019 (informe: `auditorias/A-019/informe-codex.md`) | `supabase/migrations/20261012000022_a019.sql` (+ `.down.sql`): `outbox_fence`, `outbox_freeze`, trigger `orders_keep_suppressed`, `suppress_subject` (envío en curso), `suppress_email` (conteo) |
| Código | `src/server/supabaseStore.ts` (`freezeOutboxBody`, `outboxStillMine`, `ordersToPoll`), `src/server/memoryStore.ts` (paridad), `src/server/storeSync.ts` (barrera con `LEASE_SECONDS`), `src/server/tienda.ts` (`getZones`: caché de fallos), `src/server/types.ts` |
| Pruebas nuevas | `tests/a018.integration.test.ts` (A19-01 a A19-04, base y memoria), `tests/a019.test.ts` (A19-05) |

## Requisitos y criterios
- `docs/arkitecto/DECISIONES.md`: D-67 a D-73.
- Contratos de la tienda (`docs/integracion/tienda/`): `RESPUESTA-5-TIENDA-v1.md` §4 (supresión), `RESPUESTA-6-TIENDA-v1.md`.
- Ley 1581:
  - un pedido suprimido no debe volver a guardarse con datos ni salir hacia la tienda sin que después le llegue su supresión;
  - lo que Live suprime debe llegarle a la tienda.
- Reglas del proyecto:
  - toda migración tiene `down`;
  - las funciones nuevas solo las ejecuta `service_role`;
  - nada de datos personales en los logs.

## Pruebas ejecutadas (por el equipo de Live)
| Comando | Resultado |
|---|---|
| `TEST_PG_CONTAINER=live247t-pg TEST_REST_URL=http://127.0.0.1:55483 npm test` | 174/174 |
| Cada prueba nueva, antes de corregir | en rojo por el motivo esperado (A19-01 congelaba con el arriendo vencido; A19-02 seguía en la consulta; A19-03 el aviso salía de inmediato; A19-04 contaba 2 de 3; A19-05 hacía 2 llamadas en 60 s) |
| `npx tsc --noEmit` · `npm run build` | sin errores · OK |
| Migración 22: sube, sube, baja, baja, sube dentro de `begin … rollback` | OK en las dos bases |
| Permisos de `outbox_fence` y `outbox_freeze` | `anon` y `authenticated`: no · `service_role`: sí (las dos bases) |
| `bash scripts/db-local.sh check` | OK: anon/authenticated sin acceso (30/30 denegados, incluidos objetos futuros) |
| HTTP: `a17-http` · `t3-http` · `p29-http` | 5/5 · 14/14 · 13/13 |

## Limitaciones
- Sin ejecución, red, tienda real ni Supabase real (que no tiene las migraciones 18 a 22).
- No hay prueba de concurrencia con un POST real simultáneo a la supresión.
