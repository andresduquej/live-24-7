## Hallazgos

### A20-01 — Alto — La barrera no hace atómico el envío HTTP

**Evidencia:** `src/server/storeSync.ts:61-67`; `supabase/migrations/20261012000022_a019.sql:81-94`.

`outbox_fence` es atómica y renueva el arriendo, pero la decisión ocurre antes de `postOrder`. La supresión posterior solo programa otro aviso a `locked_until + 30 s`.

**Escenario:** el ciclo pasa la barrera, la supresión limpia el outbox y el POST queda retrasado más allá del arriendo más 30 s. La supresión puede llegar primero a la tienda y el pedido original después. También puede ocurrir si el transporte acepta la conexión pero el `fetch` queda colgado más de 300 s.

**Corrección propuesta:** fencing también en la tienda receptora: generación/token de outbox invalidable, o una operación idempotente de cancelación/supresión que la tienda aplique antes de aceptar pedidos posteriores. La lectura/barrera previa no puede garantizarlo por sí sola. El retraso reduce la ventana, pero no la elimina.

---

### A20-02 — Alto — `suppress_signed` no reenvía los otros pedidos del mismo celular

**Evidencia:** `supabase/migrations/20261012000021_a018.sql:45-58`; `supabase/migrations/20261012000021_a018.sql:97-112`; `src/server/memoryStore.ts:327-335`.

`suppress_signed` llama directamente a `suppress_subject`. Este anonimiza todos los pedidos del mismo teléfono, pero solo `suppress_direct` calcula `v_more` y crea supresiones para los pedidos hermanos.

**Escenario:** existen A y B con el mismo celular y ambos fueron enviados a la tienda. La tienda solicita la supresión firmada de A. Live anonimiza A y B, pero no crea ninguna supresión para B. La tienda puede conservar B.

Esto contradice D-71: todo pedido que Live suprime debe llegar a la tienda.

**Corrección propuesta:** reutilizar en `suppress_signed` la enumeración de pedidos hermanos y encolar una supresión por cada código canónico, evitando reenviar innecesariamente el pedido que originó la solicitud si la tienda ya confirma que lo suprimió.

---

### A20-03 — Alto — Los códigos no canónicos dejan pedidos suprimidos sin aviso a la tienda

**Evidencia:** `supabase/migrations/20261010000001_init.sql:54-58` no impone formato a `orders.code`; `supabase/migrations/20261012000021_a018.sql:100-104`; `supabase/migrations/20261012000022_a019.sql:83-90`; `src/server/memoryStore.ts:353-358`.

La base permite códigos arbitrarios. Sin embargo, los pedidos hermanos y los envíos en curso solo se encolan si cumplen `^LV-[0-9A-F]{8}$`.

**Escenario:** un pedido histórico o insertado por servicio con código no canónico llega a la tienda. Una supresión por correo o teléfono lo anonimiza localmente, pero no se crea la supresión `pedido` correspondiente. Si estaba en vuelo, tampoco se programa el reenvío retrasado.

**Corrección propuesta:** imponer el formato en la base, migrar/rechazar datos históricos no canónicos, o conservar el identificador real de outbox y permitir el reenvío de supresión aunque el código no tenga la forma nueva. Marcar como **a verificar** si el entorno real garantiza que nunca existieron códigos fuera de formato.

---

### A20-04 — Medio, a verificar — Desconectar una marca puede impedir suprimir datos ya exportados

**Evidencia:** `supabase/migrations/20261012000022_a019.sql:86-90`; `supabase/migrations/20261012000021_a018.sql:94-114`.

La supresión hacia la tienda depende de que `brands.store_key` siga siendo no nulo. Si una marca tuvo pedidos enviados y luego se elimina/desactiva la integración, `suppress_direct` registra la supresión como `local` y `suppress_subject` no encola avisos.

**Escenario:** el pedido ya existe en la tienda, se desconecta la marca y después llega una solicitud de supresión. Live borra sus datos, pero no tiene destino ni cola para avisar a la tienda.

**Corrección propuesta:** guardar el destino de tienda por pedido/outbox y conservar una cola de supresión para destinos históricos; alternativamente, impedir desconectar una integración mientras existan pedidos exportados con supresiones pendientes. El contrato no aclara expresamente este ciclo de vida.

---

### A20-05 — Medio — `retryOutbox` puede borrar el arriendo de un trabajador activo

**Evidencia:** `src/server/supabaseStore.ts:329-345`; `src/server/memoryStore.ts:237-244`; `src/server/storeSync.ts:61-67`.

`retryOutbox` pone `locked_until` y `locked_by` en `null` sin comprobar que no exista un arriendo vigente.

**Escenario:** un administrador pulsa «Reintentar» mientras otro ciclo ya congeló el cuerpo y está en el POST. Otro ciclo puede reclamar la fila. La idempotencia de la tienda reduce el riesgo de duplicado, pero puede haber dos solicitudes simultáneas y carreras de estado.

**Corrección propuesta:** hacer el reintento condicional a `locked_until is null or locked_until <= now()`, o usar una función RPC que devuelva rechazo si la fila está activa. Aplicar la misma regla en memoria.

---

### A20-06 — Bajo — Las cachés de fallos de zonas crecen sin límite

**Evidencia:** `src/server/tienda.ts:181-187`, `:205-227`.

`zonesFail` conserva una entrada por `cfg.key`; solo se elimina cuando una consulta posterior tiene éxito. No hay límite de tamaño, expiración global ni política LRU. La caché positiva también carece de poda.

**Escenario:** muchas marcas o claves inválidas provocan fallos periódicos y dejan entradas permanentes en el proceso del servidor. Es una degradación de memoria, no una fuga de datos personales.

**Corrección propuesta:** poda por antigüedad/tamaño máximo o caché LRU compartida.

---

### A20-07 — Info — Las pruebas nuevas no cubren las rutas críticas anteriores

**Evidencia:** `tests/a018.integration.test.ts:270-302` prueba el pedido en vuelo, pero no la supresión firmada con pedidos hermanos; no hay prueba de códigos no canónicos, desconexión de integración ni `retryOutbox` durante un arriendo activo.

Las pruebas sí cubren expiración de arriendo, consulta de pedidos suprimidos, trigger de protección y retraso básico de supresión, pero podrían pasar aunque A20-01…05 siguieran presentes.

## No pude comprobar

- Concurrencia real entre PostgreSQL, el POST HTTP y la solicitud de supresión.
- Comportamiento de la tienda desplegada y su garantía efectiva de idempotencia.
- Si existen datos históricos con códigos no canónicos.
- Si el producto permite desconectar una marca después de haber exportado pedidos.
- No ejecuté pruebas, migraciones, servidores ni red, conforme a la restricción de solo lectura.

## Comprobaciones sin hallazgo

- `outbox_freeze` y `outbox_fence` comprueban `locked_by`, `done_at` y `locked_until > now()`. Un ciclo con arriendo ya vencido no puede congelar ni pasar la barrera.
- La renovación de 300 s se aplica tanto en PostgreSQL como en memoria.
- `ordersToPoll` excluye `suppressed_at is null` y el trigger conserva los datos personales suprimidos y limpia guía/rastreo.
- `suppress_email` cuenta pedidos con correo coincidente y pedidos adicionales del mismo celular, con paridad base/memoria para códigos canónicos.
- `getZones` separa las claves por tienda, respeta `force`, conserva zonas válidas hasta siete días y aplica la caché negativa de 60 s.
- Las funciones nuevas `outbox_freeze` y `outbox_fence` revocan `PUBLIC`, `anon` y `authenticated`, y conceden ejecución a `service_role`.
- El `down` de la migración 22 elimina el trigger y las funciones nuevas y recrea las versiones de `suppress_subject` de la 21 y `suppress_email` de la 20. La equivalencia funcional se verificó por lectura; no se ejecutó la migración.

## Resumen

| ID | Severidad | Estado |
|---|---|---|
| A20-01 | Alto | Confirmado; residual arquitectónico |
| A20-02 | Alto | Confirmado |
| A20-03 | Alto | Confirmado; existencia de datos históricos a verificar |
| A20-04 | Medio | A verificar |
| A20-05 | Medio | Confirmado |
| A20-06 | Bajo | Confirmado |
| A20-07 | Info | Confirmado |