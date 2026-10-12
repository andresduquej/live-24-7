## Hallazgos

### A19-01 — Alto — La barrera no invalida realmente un arriendo vencido

**Evidencia:**

- `supabase/migrations/20261011000011_a010_fixes.sql:16-20` permite reclamar una fila cuando `locked_until < now()`.
- `src/server/supabaseStore.ts:302-317`:

```ts
locked_by=eq.${owner}&done_at=is.null
```

y:

```ts
return rows.length === 1;
```

No se comprueba `locked_until > now()`.

- `src/server/memoryStore.ts:214-223` tiene la misma omisión.

**Escenario:** un ciclo reclama el pedido, queda suspendido más de cinco minutos y expira su arriendo. Si otro ciclo todavía no lo ha vuelto a reclamar, el ciclo antiguo conserva `locked_by = owner`; `freezeOutboxBody` y `outboxStillMine` siguen devolviendo éxito y puede enviar el pedido aunque ya no sea el propietario vigente.

Si otro ciclo sí lo reclama, cambia `locked_by` y la barrera bloquea correctamente.

**Corrección propuesta:** incluir la vigencia del arriendo en `freezeOutboxBody` y `outboxStillMine`:

```sql
locked_by = owner
and locked_until > now()
and done_at is null
```

La comprobación previa al POST debería ser una operación atómica de fencing, no una lectura independiente.

---

### A19-02 — Alto — `pollStatuses` puede volver a guardar datos de un pedido suprimido

**Evidencia:**

- `supabase/migrations/20261012000021_a018.sql:24-27` anonimiza el pedido, pero conserva `store_state`.
- `src/server/supabaseStore.ts:357-364` selecciona pedidos para consultar por `store_state=eq.enviado`, pero no filtra `suppressed_at=is.null`.
- `src/server/memoryStore.ts:248-254` tampoco excluye `suppressedAt`.
- `src/server/storeSync.ts:137-151` escribe nuevamente `storeGuide`, `storeCarrier`, `storeTrackingUrl`, estado y código.

**Escenario:** un pedido ya enviado se suprime. La supresión borra guía y rastreo, pero deja `store_state = enviado`. El siguiente `pollStatuses` consulta la tienda y vuelve a guardar guía, transportadora o URL de rastreo en Live.

Esto contradice la barrera de supresión y puede volver a mostrar información del titular en el panel.

**Corrección propuesta:**

- Añadir `suppressed_at=is.null` a `ordersToPoll`.
- Añadir `!o.suppressedAt` en el store en memoria.
- Como defensa adicional, impedir que `updateStoreFields` escriba datos de tienda cuando el pedido ya está suprimido.

---

### A19-03 — Alto — Sigue existiendo una carrera entre la barrera y el POST

**Evidencia:**

- `src/server/storeSync.ts:61-67`:

```ts
if (!(await store.outboxStillMine(row.orderId, owner))) continue;
const r = await postOrder(...);
```

- `supabase/migrations/20261012000021_a018.sql:21-23` borra cuerpo, arriendo y cierra la fila durante la supresión.

**Escenario:** `outboxStillMine` devuelve `true`; inmediatamente después comienza `suppress_subject`, pero el POST ya está a punto de salir. La solicitud contiene el cuerpo original y llega a la tienda. La supresión posterior solo puede limpiar Live y encolar otra solicitud; no puede retirar el pedido ya recibido.

El propio paquete documenta esta ventana como riesgo aceptado, pero la propiedad estricta “un pedido suprimido no sale” todavía no se cumple.

**Corrección propuesta:** requiere un mecanismo de fencing en el receptor o un protocolo de confirmación atómica. Como mínimo, la tienda debería aceptar el pedido solo con una generación/token de outbox que la supresión invalide, o existir una operación de cancelación idempotente posterior. La lectura previa al POST no puede eliminar por sí sola esta carrera.

---

### A19-04 — Bajo — El conteo de pedidos de una supresión por correo puede ser menor que los pedidos realmente afectados

**Evidencia:** `supabase/migrations/20261012000020_suppressions_a017.sql:86-97` calcula:

```sql
select array_agg(code)
from orders
where lower(correo) = v_email;
```

y devuelve:

```sql
'pedidos', coalesce(array_length(v_codes, 1), 0)
```

Pero cada `suppress_direct` puede suprimir también otros pedidos del mismo celular, según `20261012000021_a018.sql:100-112`.

**Escenario:** A tiene el correo solicitado y B comparte su celular, pero tiene otro correo. Ambos pedidos se anonimizan y se reenvían, pero la respuesta informa `pedidos = 1`.

`registros` tampoco representa únicamente pedidos, porque incluye chats y contactos.

**Corrección propuesta:** devolver por separado:

- pedidos con coincidencia exacta de correo;
- pedidos adicionales afectados por coincidencia de celular;
- total de registros locales eliminados.

O documentar explícitamente que `pedidos` significa solo “pedidos cuyo correo coincidió”.

---

### A19-05 — Bajo — La página del editor puede tardar cuatro segundos por cada carga sin caché útil

**Evidencia:**

- `src/app/admin/campanas/[id]/page.tsx:29-32` espera síncronamente `storeZonesForBrand`.
- `src/server/tienda.ts:201-219` usa timeout de 4 segundos.
- Solo se conserva caché positiva; cuando no existe una zona conocida, los fallos no se cachean.

**Escenario:** la tienda no responde y no existe caché previa, o la caché ya superó siete días. Cada entrada al editor espera el timeout completo antes de mostrar “La tienda no respondió”. No es un bloqueo infinito, pero sí una degradación visible y repetible.

**Corrección propuesta:** usar una caché negativa breve para fallos, un timeout menor específico para el editor o cargar esta información de forma diferida después de renderizar la página.

---

### A19-06 — Info — Las pruebas nuevas no cubren todas las propiedades que declaran

**Evidencia:**

- `tests/a018.integration.test.ts:57-70` prueba la barrera con un stub que siempre devuelve `false`; no prueba la expiración real del arriendo.
- `tests/a018.integration.test.ts:95-117` cubre supresión y cuerpo congelado, pero no una carrera temporal con POST real.
- `tests/n1n2.test.ts:67-89` prueba `coverageLabels` y `storeZonesForBrand`, pero no renderiza la página con un editor de otra marca.
- No hay prueba de `pollStatuses` sobre un pedido suprimido.

**Conclusión:** las pruebas detectarían varias regresiones básicas, pero podrían pasar aunque siguieran existiendo:

- el envío por arriendo expirado;
- la repoblación de guía/rastreo después de suprimir;
- una fuga de zonas en la página si cambiara la autorización;
- la carrera real entre barrera y POST.

## Comprobaciones sin hallazgo confirmado

- La ruta tienda → Live valida titular único, normaliza el código a mayúsculas y aplica `^LV-[0-9A-F]{8}$` antes de llamar a `suppressSigned`: `src/app/api/integracion/tienda/supresion/route.ts:25-42`.
- La migración 21 repite la validación antes de `nonce_use`: `supabase/migrations/20261012000021_a018.sql:49-57`.
- El `422` devuelve un error genérico y no expone si existía el pedido: `route.ts:41-43`.
- La autorización de la página comprueba que un editor solo acceda a campañas de su marca: `src/app/admin/campanas/[id]/page.tsx:19-32`.
- Las etiquetas de zonas proceden de claves DIVIPOLA y React las escapa; no observé XSS en `coverageLabels` ni en `CampaignEditor`.
- `addUpsell`, `retryOutbox` y `releaseOutbox` no reabren normalmente un envío suprimido; la fila queda cerrada y el pedido queda rechazado para reenvío.

## Resumen

| ID | Severidad | Estado |
|---|---|---|
| A19-01 | Alto | Confirmado |
| A19-02 | Alto | Confirmado |
| A19-03 | Alto | Confirmado y documentado como riesgo aceptado |
| A19-04 | Bajo | Confirmado |
| A19-05 | Bajo | Confirmado |
| A19-06 | Info | Brecha de cobertura de pruebas |

No ejecuté pruebas, migraciones, servidores ni red. No pude comprobar en PostgreSQL real la concurrencia exacta entre `outboxStillMine`, expiración de arriendo, supresión y `POST`, ni verificar el comportamiento de una tienda desplegada.