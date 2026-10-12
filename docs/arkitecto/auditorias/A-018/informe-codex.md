## Hallazgos

### A18-01 — Alto — Carrera entre supresión y envío de pedido

**Evidencia:**

- `supabase/migrations/20261012000019_suppress_email.sql:21-22`

```sql
update store_outbox
set body = null, done_at = coalesce(done_at, now()),
    last_error = 'suprimido', locked_until = null
```

No se limpia `locked_by`.

- `src/server/storeSync.ts:43-62`: un worker conserva `ctx`/`body` y ejecuta `postOrder` sin volver a comprobar que el pedido siga suprimido.
- `src/server/supabaseStore.ts:304-311`: `freezeOutboxBody` todavía puede aceptar el cuerpo porque `locked_by` sigue siendo el del worker.

**Escenario:** el worker reclama un pedido y obtiene sus datos; después llega una supresión. La base anonimiza el pedido, pero el worker puede congelar/enviar el cuerpo original a la tienda.

**Corrección:** introducir una barrera atómica inmediatamente antes del POST: comprobar `done_at IS NULL`, `locked_by = owner` y `suppressed_at IS NULL`. La supresión debe invalidar el arriendo o un token/generación de envío. El worker también debe revalidar después de construir el cuerpo.

### A18-02 — Medio — La ruta firmada acepta códigos de pedido no canónicos y gasta la firma

**Evidencia:**

- `src/app/api/integracion/tienda/supresion/route.ts:29`

```ts
/^LV-[A-Z0-9]{4,16}$/
```

- `supabase/migrations/20261012000020_suppressions_a017.sql:9-11`: `suppress_signed` solo exige que exista exactamente un titular y llama a `nonce_use` antes de suprimir.

**Escenario:** un cuerpo firmado con `{"pedidoLive":"LV-ABCD"}` pasa la ruta, consume la firma y puede responder `200 { registros: 0 }`. Si existiera un pedido legado con ese código, podría suprimirlo pese a no cumplir el formato contractual de ocho caracteres.

**Corrección:** usar `^LV-[0-9A-F]{8}$` en la ruta y repetir la validación de pedido/teléfono dentro de `suppress_signed`, antes de `nonce_use`.

### A18-03 — Medio — El límite de 72 horas permite un intento adicional en el borde

**Evidencia:** `src/server/storeSync.ts:169, 201-203`

```ts
now() - Date.parse(row.retryFrom ?? row.createdAt) > GIVE_UP_MS
```

**Escenario:** exactamente al cumplirse 72 horas, `giveUp()` es falso; se realiza otro POST y se programa otro reintento. El siguiente ciclo finalmente marca la fila como fallida, pero el envío ya ocurrió fuera del límite.

**Corrección:** usar `>=` y comprobar la fecha límite antes de llamar a `postSuppression`, también en el camino de excepción.

### A18-04 — Medio — Supresión por correo puede suprimir localmente más pedidos de los que reenvía

**Estado:** a verificar contra la semántica real de la tienda.

**Evidencia:**

- `supabase/migrations/20261012000019_suppress_email.sql:53-56` recoge solo códigos cuyo correo coincide.
- `supabase/migrations/20261012000019_suppress_email.sql:17-20` hace que `suppress_subject` también coincida por teléfono.

**Escenario:** dos pedidos de la misma marca comparten teléfono, pero solo uno tiene el correo solicitado. `suppress_direct` puede anonimizar ambos pedidos localmente, mientras que la cola solo contiene el código del pedido cuyo correo coincidía. Si la tienda no expande un `pedidoLive` al resto del titular por teléfono, el segundo pedido no se suprime allí.

**Corrección:** definir explícitamente la semántica del titular en el contrato. Si la supresión por correo debe afectar únicamente pedidos con ese correo, hacer la selección por correo y reenviar cada código afectado. Añadir una prueba con dos pedidos del mismo teléfono y correos distintos.

### A18-05 — Bajo — `memoryStore` no reproduce la atomicidad de firma + supresión

**Evidencia:** `src/server/memoryStore.ts:303-306`

```ts
if (!(await this.useNonce(sigHash, ttl))) return null;
return this.suppressSubject(brandId, orderCode, phone);
```

La memoria registra el nonce antes de la supresión y no lo revierte si `suppressSubject` lanza. La base ejecuta ambas operaciones dentro de la transacción de `suppress_signed`.

**Escenario:** un fallo interno devuelve `503`; al reintentar con la misma firma, el store en memoria responde como firma repetida aunque la supresión no se completó.

**Corrección:** implementar rollback del nonce ante excepción o encapsular ambas operaciones en una operación transaccional equivalente.

## Comprobaciones sin hallazgo confirmado

- La unión de duplicados de migración 20 particiona por `brand_id`, `kind` y el titular; suma `local_records` y conserva preferentemente la fila pendiente. No observé mezcla entre marcas o titulares.
- El índice único parcial de expresión y el `ON CONFLICT` tienen la misma clave y predicado. No pude ejecutar PostgreSQL para validar el parser.
- Dos `suppress_direct` concurrentes no deberían duplicar una fila: el índice activo serializa el conflicto. `suppression_retry` tampoco duplica, aunque una carrera puede producir `unique_violation` y terminar como error genérico del panel.
- `suppression_retry` reinicia `retry_from` y limpia el arriendo. La reapertura desde `suppress_direct` no limpia defensivamente `locked_by/locked_until`; en el flujo normal las filas fallidas ya llegan sin arriendo.
- `postSuppression` solo acepta `202` con `ok`, `estado`, `solicitud` y `plazo` válidos.
- La validación de cuerpos inválidos en la ruta entrante ocurre antes de `suppressSigned`; esos `422` no gastan la firma.
- Los `down` de 20 y 19 restauran columna/índice/funciones en el orden inverso esperado. El `down` de 18 bloquea estados `pendiente`/`fallido`; solo se salta mediante la guarda explícita `set live247.allow_suppressions_down = 'on'`.
- `Referrer-Policy: same-origin` no muestra una fuga ni una regresión aparente; evita enviar el referrer a otros orígenes y conserva el POST de confirmación mismo-origen.

## Resumen

| ID | Severidad | Estado |
|---|---|---|
| A18-01 | Alto | Confirmado |
| A18-02 | Medio | Confirmado |
| A18-03 | Medio | Confirmado |
| A18-04 | Medio | A verificar |
| A18-05 | Bajo | Confirmado en `memoryStore` |

No ejecuté servidores, red, migraciones ni pruebas. El paquete declara 154/154 pruebas, pero ese resultado no fue reproducido durante esta auditoría.