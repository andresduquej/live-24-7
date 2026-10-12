# A-017 · Evaluación (informe de Codex `informe-codex.md`, solo lectura, sesión nueva)

**Versión auditada:** `f40a5e6..73a6599`, que incluye D-67 (supresión pedida a Live → tienda) y las correcciones de A-016. D-68 (supresión por correo), P-35 y estas correcciones quedan para A-018.

**Sin hallazgo, según el auditor:**
- Solo el operador registra o reintenta supresiones (`isAdmin` + `sameOrigin`).
- `suppress_direct` anonimiza y encola en la misma transacción.
- El arriendo funciona: `FOR UPDATE SKIP LOCKED`, con dueño, y `finish` solo lo cierra ese dueño.
- La firma HMAC, el token y la fecha van bien.
- No hay inyección SQL, ni XSS en el panel, ni datos personales en los logs.
- A-016 no deja ningún camino que falle abierto.

| # | Severidad | Decisión | Corrección | Evidencia |
|---|---|---|---|---|
| A17-01 | Alto | ✅ Aceptado. Campos extra: se ignoran | En `/api/integracion/tienda/supresion`: el cuerpo debe ser un objeto con **un solo** titular (`pedidoLive` o `whatsapp`) y con valor válido (WhatsApp de 10 dígitos o 57 + 10). Si no, responde 422 antes de gastar la firma. `suppress_signed` (migración 20) y el store en memoria hacen la misma comprobación. Los campos extra no amplían lo que se borra; rechazarlos rompería la compatibilidad con la tienda sin ganar seguridad. | `t3.test.ts` en memoria y en la base: primero en rojo, luego en verde. `scratch/a17-http.mts`: en rojo daba 503/200/200/503; ahora 5/5 (422, 422, 422, 422, 200). |
| A17-02 | Alto | ✅ Aceptado | `postSuppression` solo da por recibida la solicitud con un **202** que traiga `ok: true`, `estado: "pendiente"`, `solicitud` y un `plazo` AAAA-MM-DD válido (R5 §4). Cualquier otro 2xx se trata como temporal: conserva el dato, reintenta y a las 72 h queda «fallida». | `t3.test.ts` A17-02: en rojo devolvía `ok` en lugar de `temporal`; ahora en verde. |
| A17-03 | Alto (solo en memoria) | ✅ Aceptado | `memoryStore.suppressSubject` ahora borra los mensajes del chat por teléfono y por los correos de los pedidos del titular, y los contactos con esos correos, igual que la base. El seguimiento vive en `leads`, que ya se borran. | `t3.test.ts` A17-03: en rojo daba 1 en lugar de 3; ahora en verde. |
| A17-04 | Medio | ✅ Aceptado | Se eliminó `subject_hash` (migración 20). Tras el 202 no queda ni el dato ni un hash; solo la fecha, la marca, el tipo, el conteo y el número y plazo de la tienda. La deduplicación usa el dato mientras sigue guardado. | `t3.test.ts` A17-04/05: la columna no existe. |
| A17-05 | Medio | ✅ Aceptado | Índice único `(marca, tipo, dato)` sobre las solicitudes pendientes y fallidas. Si llega otra solicitud de la misma persona, se suma a la pendiente o reabre la fallida con 72 h nuevas. La migración une los duplicados previos. | `t3.test.ts` en la base y en memoria: primero en rojo, luego en verde. Unión de duplicados probada: 2 + 3 registros quedan en 1 fila pendiente con 5. |
| A17-06 | Medio | ✅ Aceptado y ampliado | El `catch` respeta el límite de 72 h y pasa la solicitud a «fallida». El mismo fallo estaba en el **409 repetido**, que también se corrigió. | `t3.test.ts` A17-06 con un store de prueba: en rojo quedaba `pendiente`; ahora en verde (`fallido`; `enviado` y luego `fallido`). |
| A17-07 | Medio | ✅ Aceptado | El down de la migración 18 se niega si hay supresiones pendientes o fallidas, salvo `set live247.allow_suppressions_down = 'on'` tras un respaldo. | En rojo, el down anterior borraba la cola con una fila pendiente. Ahora, sin permiso da error y con permiso baja (todo dentro de una transacción revertida, en `live247t`). |

## Además (RESPUESTA-6 de la tienda, §2)
`ssoPage()` usa `Referrer-Policy: same-origin` en lugar de `no-referrer`. Con `no-referrer`, el POST de confirmación saldría con `Origin: null`, y hoy solo funciona porque `next.config.ts` pone una cabecera global. La prueba de `sso.test.ts` pasó de rojo a verde y `scratch/sso-http.mts` da 25/25. La cabecera efectiva sigue siendo la global, `strict-origin-when-cross-origin`.

## Sin comprobar (lo dice el auditor)
- Una caída entre el 202 y guardar «enviado» reenvía la solicitud. La tienda no borra en automático: el comercio la ejecuta una vez, así que el duplicado es inofensivo. Queda a verificar en staging.
- No se probaron Supabase real ni la tienda real.

## Pruebas
- `npm test`: 154/154. `tsc`: sin errores. `next build`: OK.
- `db-local.sh check`: 30/30 en las dos bases.
- Permisos de `suppress_email`, `suppress_direct` y `suppress_signed`: denegados para `anon` y `authenticated`; permitidos para `service_role`.
- Migración 20: sube, sube, baja, baja, sube dentro de `begin … rollback` en las dos bases. Respaldo con `pg_dump` (15 tablas) y aplicada.
- HTTP: `a17-http` 5/5 · `t3-http` 14/14 · `p29-http` 13/13 · `sso-http` 25/25.

## Siguiente
A-018: D-68 (migraciones 19 y 20), las correcciones de A-017 y el cambio de R6 §2.
