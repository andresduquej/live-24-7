# A-021 · Paquete de auditoría

**Versión:** `main` (commit de este paquete) · **Diferencia:** `f52de1a..1968d4e` (solo `src`, `supabase/migrations`, `tests`, `scripts`) · **Nivel:** seguridad + integridad de datos (Ley 1581) + concurrencia. Sesión nueva, solo lectura, sin red.

## Alcance
| Parte | Archivos principales |
|---|---|
| D-77 · correcciones de A-020 (informe: `auditorias/A-020/informe-codex.md`) | `supabase/migrations/20261012000023_a020.sql` (+ `.down.sql`): `suppress_signed` reenvía los otros pedidos del titular, restricción `orders_code_canonico`, función `outbox_retry` |
| Código | `src/server/supabaseStore.ts` (`retryOutbox` → `rpc/outbox_retry`), `src/server/memoryStore.ts` (paridad: `suppressSigned`, `createOrder`, `retryOutbox`) |
| Base real nueva (P-15) | `scripts/esquema-real.sh`: genera `supabase/esquema-completo.sql` (todas las subidas en una transacción) y `supabase/esquema-quitar.sql` (borra solo lo de Live, del catálogo), y los prueba en el Postgres de Supabase. Los dos `.sql` generados no van en el diff |
| Pruebas | `tests/a020.integration.test.ts` (nuevo) y códigos de pruebas antiguas llevados a la forma canónica (`supabaseStore.integration`, `chat`, `server`) |

## Requisitos y criterios
- `docs/arkitecto/DECISIONES.md`: D-67 a D-77.
- Contratos de la tienda (`docs/integracion/tienda/`): `RESPUESTA-5-TIENDA-v1.md` §4 (supresión) y `RESPUESTA-6-TIENDA-v1.md`.
- Ley 1581: lo que Live suprime debe llegarle a la tienda, y un pedido suprimido no vuelve a guardarse con datos.
- Reglas del proyecto:
  - toda migración tiene `down`;
  - las funciones nuevas solo las ejecuta `service_role`;
  - nada de datos personales en los logs;
  - el script de la base real no toca bases del proyecto ni Supabase real.

## Pruebas ejecutadas (por el equipo de Live)
| Comando | Resultado |
|---|---|
| `TEST_PG_CONTAINER=live247t-pg TEST_REST_URL=http://127.0.0.1:55483 npm test` | 180/180 |
| Pruebas nuevas, antes de corregir | rojo por el motivo esperado: A20-02 no reenviaba ningún pedido hermano; A20-03 aceptaba `LV-` en minúsculas (el primer intento falló por un código repetido, se rehízo con códigos al azar); A20-05 reabría con un arriendo vigente |
| `npx tsc --noEmit` · `npm run build` | sin errores · OK |
| Migración 23: sube, sube, baja, baja, sube dentro de `begin … rollback` | OK en live247 y live247t |
| `outbox_retry` | `anon`: no · `service_role`: sí |
| `bash scripts/esquema-real.sh` | ✅ 24 migraciones: subir 15 tablas / 35 funciones → quitar 0/0 (pgcrypto intacta) → subir 15/35; `anon` sin acceso; mismas tablas que live247 |
| HTTP: `a17` · `t3` · `p29` · `a18` · `a18-envio` | 5/5 · 14/14 · 13/13 · 5/5 · 4/4 |

## Limitaciones
- Sin ejecución, red, tienda real ni Supabase real, que sigue vacío.
- En live247t se normalizaron 128 códigos de pruebas antiguas antes de la restricción. live247 tenía 0 fuera de formato.
