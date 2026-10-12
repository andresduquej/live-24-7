Resultado: encontré 7 hallazgos confirmados. La autorización del panel sí queda limitada al operador y las correcciones A-016 revisadas no muestran un nuevo fallo abierto.

### A17-01 — Alto — La supresión entrante acepta dos titulares a la vez

**Evidencia:** `src/app/api/integracion/tienda/supresion/route.ts:24-30`

```ts
const code = ... ? body.pedidoLive : null;
const phone = ... ? wa : null;
if (!code && !phone) ...
const n = await store.suppressSigned(..., code, phone);
```

La ruta no exige que exactamente uno de `pedidoLive` y `whatsapp` exista. `suppress_subject` aplica la condición con `OR` sobre ambos identificadores (`supabase/migrations/20261011000012_a011_fixes.sql:125-132`).

**Escenario:** una solicitud firmada con el pedido de A y el WhatsApp de B anonimiza pedidos de ambos titulares y borra contactos/chat asociados a B.

**Corrección:** validar `Boolean(code) !== Boolean(phone)` y rechazar campos extra antes de gastar la firma. Repetir la validación dentro de `suppress_signed`.

### A17-02 — Alto — Cualquier respuesta 2xx puede borrar el dato local

**Evidencia:** `src/server/tienda.ts:266-276`

```ts
if (r.status >= 200 && r.status < 300) return { kind: "ok", ... };
```

`processSuppressions` trata ese resultado como enviado (`src/server/storeSync.ts:184-188`). No se exige `status === 202`, `ok: true`, `estado: "pendiente"`, `solicitud` válida ni `plazo` válido.

**Escenario:** un proxy o una versión incorrecta de la tienda responde `200`, `204` o `202 {}`. Live marca la solicitud como enviada y elimina `pedido_live`/`whatsapp` (`migration 18:95-96`), aunque la tienda no haya registrado una solicitud válida.

**Corrección:** aceptar únicamente `202` con el esquema completo del contrato; cualquier otro 2xx debe quedar como error temporal o definitivo sin borrar el titular.

### A17-03 — Alto — `memoryStore` no borra el chat

**Evidencia:** el chat conserva teléfono/correo en `src/server/memoryStore.ts:65`; `suppressSubject` solo modifica pedidos y elimina leads (`:307-323`).

El fallback de memoria puede activarse en producción con `ALLOW_MEMORY_STORE=1` (`src/server/store.ts:19-23`).

**Escenario:** la supresión anonimiza pedidos y contactos, pero los mensajes de chat del titular siguen almacenados y visibles en `/admin/chat`.

**Corrección:** eliminar mensajes por marca, teléfono y correos asociados; eliminar también estructuras de seguimiento relacionadas. Idealmente, no habilitar este fallback en producción.

### A17-04 — Medio — El hash retenido es reversible por fuerza bruta

**Evidencia:** `supabase/migrations/20261012000018_live_suppressions.sql:49`

```sql
sha256(convert_to(v_kind || ':' || coalesce(p_order_code, v_phone), 'UTF8'))
```

También se usa SHA-256 sin clave en `src/server/memoryStore.ts:332`.

**Escenario:** quien obtenga una copia de la base puede probar los 2³² códigos de pedido o los teléfonos colombianos y recuperar el identificador suprimido.

**Corrección:** usar HMAC-SHA-256 con un secreto privado o un identificador aleatorio opaco; no usar un hash público de un dominio pequeño.

### A17-05 — Medio — El índice único no cubre solicitudes fallidas

**Evidencia:** `migration 18:31` solo indexa `state = 'pendiente'`; la inserción deduplica únicamente ese estado (`:52-59`).

**Escenario:** una solicitud falla con 422, queda `fallido`; una nueva solicitud idéntica crea otra fila `pendiente`. Tras enviarla, la fila antigua conserva el dato y puede reenviarse otra vez mediante `suppression_retry` (`:102-109`).

**Corrección:** deduplicar conjuntamente `pendiente` y `fallido`, o reabrir la fila fallida existente en vez de crear otra.

### A17-06 — Medio — El camino de excepción ignora el límite de 72 horas

**Evidencia:** `src/server/storeSync.ts:205-208`

```ts
await finish({ state: "pendiente", ... });
```

El `catch` siempre reprograma, sin llamar a `giveUp()`.

**Escenario:** una excepción inesperada después de 72 horas deja la fila pendiente y permite reintentos indefinidos, conservando el dato del titular.

**Corrección:** aplicar la misma decisión de abandono de 72 horas en el `catch`; registrar `fallido` cuando sea posible y evitar nuevos envíos después del plazo.

### A17-07 — Medio — El `down` elimina la cola sin protección

**Evidencia:** `supabase/migrations/20261012000018_live_suppressions.down.sql:1-7`

```sql
drop table if exists store_suppressions;
```

No comprueba si existen solicitudes `pendiente` o `fallido`. El down de la migración anterior sí bloquea esa situación (`20261011000009_store_integration.down.sql:8-13`).

**Escenario:** un rollback elimina solicitudes ya ejecutadas localmente pero aún no notificadas a la tienda; no queda forma de reintentarlas.

**Corrección:** bloquear el down con solicitudes activas, salvo una variable explícita de confirmación, y exigir respaldo/exportación.

### Resumen

| ID | Severidad | Estado |
|---|---|---|
| A17-01 | Alto | Confirmado |
| A17-02 | Alto | Confirmado |
| A17-03 | Alto | Confirmado bajo `memoryStore` |
| A17-04 | Medio | Confirmado |
| A17-05 | Medio | Confirmado |
| A17-06 | Medio | Confirmado |
| A17-07 | Medio | Confirmado |

Comprobaciones sin hallazgo confirmado: solo el operador puede registrar o reintentar (`isAdmin` + `sameOrigin`); los editores de marca quedan fuera. `suppress_direct` realiza la anonimización y creación de cola en la misma transacción. `suppression_claim` usa `FOR UPDATE SKIP LOCKED`, arriendo y dueño; `suppression_finish` solo acepta al dueño. Las cabeceras HMAC, token y formato de fecha saliente son correctos. No observé inyección SQL, XSS en el panel ni datos personales en los logs revisados.

A-016: `revokePrevious` persiste la revocación antes de abrir la nueva sesión y gasta el `jti` después; no encontré un camino fail-open. `getZones` deja de usar caché después de 7 días. `db-local.sh reset` conserva el volumen y `wipe` exige `--yes`.

No pude comprobar Supabase real, la tienda real, staging, despliegue de cabeceras/TLS ni el comportamiento tras un crash entre recibir `202` y guardar `enviado`. Tampoco ejecuté pruebas, servidores ni red.