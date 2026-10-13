# A-022 · Paquete de auditoría

**Versión:** `main` (commit de este paquete) · **Diferencia:** `12e77c9..WORKTREE` (solo `src`, `supabase/migrations`, `tests`, `scripts`, `package.json`) · **Nivel:** seguridad + integridad de datos (Ley 1581) + concurrencia + operación de la base real. Sesión nueva, solo lectura, sin red.

## Alcance
| Parte | Archivos principales |
|---|---|
| D-78 · correcciones de A-021 (informe: `auditorias/A-021/informe-codex.md`) | `supabase/migrations/20261012000024_a021.sql` (+ `.down.sql`): `suppress_signed` y `suppress_direct` reenvían a la tienda los otros pedidos que la llamada suprimió (`suppressed_at = now()`), buscados **después** de suprimir. La migración 23 se detiene si hay códigos viejos fuera de formato |
| Base real nueva (P-15) | `scripts/esquema-real.sh`: contenedor propio con nombre al azar, solo Docker local. `esquema-quitar.sql` con guarda contra objetos ajenos, sin cascade y en orden de dependencias. Exige permisos de `anon` en cero e inventario completo igual a live247. Los `.sql` generados no van en el diff |
| Panel | `src/app/admin/page.tsx`: mensaje de «Reintentar» |
| Pruebas | `tests/a021.integration.test.ts`: carrera con una costura en la base, migración con una fila vieja y supresión pedida por WhatsApp. `scripts/limpiar-base-pruebas.sh`, llamado por `npm test`: cierra en la base AISLADA lo que dejaron corridas anteriores |

## Requisitos y criterios
- `docs/arkitecto/DECISIONES.md`: D-67 a D-78.
- Contratos de la tienda (`docs/integracion/tienda/`): `RESPUESTA-5-TIENDA-v1.md` §4 (supresión) y `RESPUESTA-6-TIENDA-v1.md`.
- Ley 1581: lo que Live suprime debe llegarle a la tienda, y un pedido suprimido no vuelve a guardarse con datos.
- Reglas del proyecto:
  - toda migración tiene `down`;
  - las funciones solo las ejecuta `service_role`;
  - nada de datos personales en los logs;
  - los scripts de pruebas y de la base real nunca tocan live247 ni Supabase real.

## Pruebas ejecutadas (por el equipo de Live)
| Comando | Resultado |
|---|---|
| `TEST_PG_CONTAINER=live247t-pg TEST_REST_URL=http://127.0.0.1:55483 npm test` | 183/183 en 23 s, después de cerrar 143 envíos y 205 supresiones de corridas anteriores |
| Pruebas nuevas, antes de corregir | rojo por el motivo esperado: A21-01, B suprimido pero 0 avisos; A21-02, la migración pasaba con una fila vieja; control de `esquema-quitar`, borraba la vista ajena |
| Migraciones 23 y 24: sube, sube, baja, baja, sube dentro de `begin … rollback` | OK en live247 y live247t |
| `bash scripts/esquema-real.sh` | ✅ 25 migraciones: 15 tablas y 35 funciones; con objetos ajenos se niega; quitar deja 0 y 0; `anon` 0 y 0; inventario de 351 objetos igual a live247 |
| HTTP: `a17` · `t3` · `p29` · `a18` · `a18-envio` | 5/5 · 14/14 · 13/13 · 5/5 · 4/4 |

## Limitaciones
- Sin ejecución, red, tienda real ni Supabase real, que sigue vacío.
- La costura de A21-01 renombra `suppress_subject` en la base aislada durante unos 10 s y la restaura al terminar.

## Ronda 2

Incluye migración 25, protección de la auxiliar, limpieza de pruebas con identidad local, serialización de `npm test` y regresiones A21/A22.
