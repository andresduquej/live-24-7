# A-019 · Paquete de auditoría

**Versión:** `main` (commit de este paquete) · **Diferencia:** `daa640b..2443b06` · **Nivel:** seguridad + integridad de datos (Ley 1581) + autorización. Sesión nueva, solo lectura, sin red.

## Alcance
| Parte | Archivos principales |
|---|---|
| D-71 · correcciones de A-018 (informe: `auditorias/A-018/informe-codex.md`) | `supabase/migrations/20261012000021_a018.sql` (+ `.down.sql`): `suppress_subject` quita el arriendo del envío, `suppress_signed` valida antes de gastar la firma, `suppression_enqueue` y `suppress_direct` reenvían cada pedido suprimido del titular. `src/server/storeSync.ts`: barrera `outboxStillMine` antes del POST en `processOutbox`; 72 h con `>=` y antes de intentar en `processSuppressions`. `src/server/supabaseStore.ts` (`freezeOutboxBody`, `outboxStillMine`, `suppressSigned`), `src/server/memoryStore.ts` (paridad), `src/server/types.ts`, `src/app/api/integracion/tienda/supresion/route.ts` |
| P-49 · zonas sin envío de la tienda en el editor (solo lectura) | `src/lib/order.ts` (`coverageLabels`), `src/server/storePolicy.ts` (`storeZonesForBrand`), `src/app/admin/campanas/[id]/page.tsx`, `src/components/CampaignEditor.tsx` |
| Pruebas nuevas | `tests/a018.integration.test.ts`, `tests/t3.test.ts` (A18-03, A18-05, A17-06 ajustada), `tests/n1n2.test.ts` (P-49) |

## Requisitos y criterios
- `docs/arkitecto/DECISIONES.md`: D-50, D-63, D-65 a D-71.
- Contratos de la tienda (`docs/integracion/tienda/`): `RESPUESTA-5-TIENDA-v1.md` §2 (zonas N1) y §4 (supresión), `RESPUESTA-6-TIENDA-v1.md`.
- Ley 1581:
  - un pedido suprimido no debe salir hacia la tienda ni volver a guardarse con datos;
  - lo que Live suprime debe llegarle a la tienda.
- Reglas del proyecto:
  - autorización en el servidor: el editor de una marca solo ve lo suyo;
  - toda migración tiene `down`;
  - nada de datos personales en los logs.

## Pruebas ejecutadas (por el equipo de Live)
| Comando | Resultado |
|---|---|
| `TEST_PG_CONTAINER=live247t-pg TEST_REST_URL=http://127.0.0.1:55483 npm test` | 165/165, dos corridas seguidas |
| `npx tsc --noEmit` · `npm run build` | sin errores · OK |
| `bash scripts/db-local.sh check` (las dos bases) | 30/30 denegados |
| `suppression_enqueue` | `anon` y `authenticated`: no · `service_role`: sí |
| Migración 21: sube, sube, baja, baja, sube dentro de `begin … rollback` | OK en las dos bases; la baja sola restaura las versiones de 19 y 20 |
| HTTP: `a18-http` (ruta tienda→Live) · `a18-envio-http` (un pedido normal de la marca integrada sale: `enviado`, sin cuerpo guardado) · `a17-http` · `t3-http` · `p29-http` · `p49-http` | 5/5 · 4/4 · 5/5 · 14/14 · 13/13 · 5/5 |

## Limitaciones
- Sin ejecución, red, tienda real ni Supabase real (que no tiene las migraciones 18 a 21).
- La ventana entre la barrera y el POST (milisegundos) queda documentada en D-71 como riesgo aceptado.
