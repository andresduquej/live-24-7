# A-016 · Paquete de auditoría

**Versión:** `main@f40a5e6` · **Diferencia:** `04acd23..f40a5e6` (30 archivos, +957/−106) · **Nivel:** seguridad + integridad (permisos, firmas, sesiones, SSRF, datos), sesión nueva, solo lectura, sin red.

## Alcance
| Parte | Archivos principales |
|---|---|
| Correcciones de A-015 (informe anterior: `auditorias/A-015/informe-codex.md`) | `src/server/flashToken.ts`, `src/app/api/oferta/route.ts`, `src/app/api/solicitudes/route.ts`, `src/lib/flashClient.ts`, `src/server/domains.ts` (`ipv6Groups`, `privateAddress`) |
| D-65 · acceso desde la tienda con su formulario; GET firmados sin método; resumen con `pedidos`/`creado`; N2 `upsell.disponible` | `src/server/sso.ts`, `src/app/api/integracion/sso/route.ts`, `src/server/tiendaSignature.ts` (`getSigned`), `src/app/api/integracion/lives/route.ts`, `src/app/api/integracion/dominio/route.ts`, `src/lib/catalog.ts` |
| D-66 · confirmación del acceso (sesión pendiente) | `src/app/api/integracion/sso/confirmar/route.ts`, `src/server/sso.ts` (`createPending`, `readPending`, `ssoPage`) |
| D-63 · zonas de la tienda (N1) e «Importar de la tienda» (N2) | `src/server/tienda.ts` (`getZones`, `getCatalog`), `src/server/storePolicy.ts`, `src/app/api/admin/catalogo/route.ts`, `src/components/CampaignEditor.tsx`, `src/lib/catalog.ts` |
| D-64 · base local persistente | `scripts/db-local.sh` |

## Requisitos y criterios (decisiones vigentes)
- `docs/arkitecto/DECISIONES.md`: D-60 (precio con cuenta regresiva y permiso firmado por visitante), D-61 (dominios), D-62 (acceso sin contraseña: sesión de editor de UNA marca, 2 h; pedidos, chat, contactos, métricas y CSV solo del operador), D-63, D-64, D-65, D-66.
- Contratos con la tienda: `docs/integracion/RESPUESTA-LIVE-*.md` (Live) y, como referencia, `docs/integracion/tienda/RESPUESTA-4-TIENDA-v1.md` y `RESPUESTA-5-TIENDA-v1.md` (lo que la tienda envía y espera).
- Reglas: autorización en el servidor; secretos solo en variables de entorno; sin datos de compradores en respuestas a la tienda salvo lo pactado; migraciones con `down`.

## Pruebas ejecutadas (por el equipo de Live)
| Comando | Resultado |
|---|---|
| `TEST_PG_CONTAINER=live247t-pg TEST_REST_URL=http://127.0.0.1:55483 npm test` | 135/135 |
| `npx tsc --noEmit` | sin errores |
| `npm run build` | OK |

## Limitaciones
- Sin ejecución, red, DNS, TLS ni la tienda real. Supabase real no tiene estas migraciones.
- `next start` local con `LOCAL_TEST_MODE=1`, http (sin `Secure`).
