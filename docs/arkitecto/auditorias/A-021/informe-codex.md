## Hallazgos

### A21-01 — Alto — La enumeración de pedidos hermanos no es atómica con la supresión

**Evidencia:** [20261012000023_a020.sql](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/supabase/migrations/20261012000023_a020.sql:16), [20261012000022_a019.sql](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/supabase/migrations/20261012000022_a019.sql:77), [memoryStore.ts](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/src/server/memoryStore.ts:339).

`suppress_signed` enumera los códigos hermanos y luego llama a `suppress_subject`; esta última vuelve a consultar las filas que suprime. Bajo concurrencia, un pedido nuevo del mismo celular puede entrar entre ambas consultas: `suppress_subject` lo anonimiza, pero no aparece en `v_more` y no se crea su aviso a la tienda. La secuencia equivalente en memoria también separa la enumeración de la supresión.

**Escenario:** se firma la supresión de A; mientras se procesa, se crea B con el mismo teléfono. Live suprime A y B, pero la cola solo incluye los hermanos vistos antes de B.

**Corrección propuesta:** obtener y encolar los códigos realmente afectados dentro de una operación atómica, o serializar creación y supresión por marca/teléfono. Las pruebas actuales no cubren esta carrera.

**A verificar:** `suppress_subject` también puede encolar el pedido solicitado si su outbox tenía un envío en curso: A19-03 lo programa para después del arriendo más 30 segundos ([20261012000022_a019.sql](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/supabase/migrations/20261012000022_a019.sql:81)). Es una salvaguarda para que el POST en vuelo no llegue después sin aviso, pero contradice literalmente “no reenviar el pedido que la tienda pidió”. Acordar si esa excepción es intencional y probarla. Para una solicitud firmada por WhatsApp, Live suprime por teléfono; no genera avisos individuales de vuelta, lo cual parece coherente si la tienda ya conoce el titular solicitado.

### A21-02 — Alto — `NOT VALID` deja filas antiguas que después no se pueden modificar

**Evidencia:** [20261012000023_a020.sql](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/supabase/migrations/20261012000023_a020.sql:36), [20261012000022_a019.sql](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/supabase/migrations/20261012000022_a019.sql:95), [solicitudes/route.ts](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/src/app/api/solicitudes/route.ts:17).

La validación condicional evita fallar al instalar la migración si hay códigos viejos inválidos, pero PostgreSQL aplica el `CHECK` a todo `INSERT` y `UPDATE` posterior, aunque la restricción siga sin validar. La supresión anonimiza con `UPDATE`; también puede fallar un cambio de estado o una actualización de guía sobre una fila vieja inválida. El `DELETE` físico no está bloqueado por el `CHECK`, pero no resuelve esos flujos ordinarios.

**Escenario:** una fila heredada tiene código no canónico. La tienda solicita su supresión; el `UPDATE` de `suppress_subject` falla por la restricción. La transacción SQL revierte también el nonce y cualquier cola, así que no queda supresión parcial en la base, pero el caso no se completa.

**Corrección propuesta:** antes de añadir la restricción, migrar/corregir los códigos viejos —preservando referencias— o definir una estrategia explícita para que esas filas puedan transicionarse. Un `CHECK NOT VALID` por sí solo no permite actualizar el resto de sus columnas. Los pedidos nuevos de `/api/solicitudes` sí generan el formato canónico; la memoria rechaza códigos no canónicos, pero no reproduce la limitación de filas heredadas.

**A verificar:** el paquete dice que en `live247t` se normalizaron códigos viejos y en `live247` no había códigos inválidos; no pude verificar los datos de otra base.

### A21-03 — Alto — `esquema-quitar.sql` no se limita a objetos de Live

**Evidencia:** [esquema-real.sh](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/scripts/esquema-real.sh:46).

El SQL generado borra todas las tablas de `public`, sus dependencias con `CASCADE`, y luego todas las funciones y tipos enumerados en ese esquema. El catálogo no distingue objetos creados por Live de objetos de otra aplicación o extensiones instaladas en `public`.

**Escenario:** al usar el archivo de limpieza en una base que ya tenga una tabla ajena en `public`, también se borra esa tabla y pueden caer sus objetos dependientes.

**Corrección propuesta:** restringir el borrado a un inventario explícito de objetos de Live y probarlo frente a una tabla/función ajena de control. La limpieza solo es segura si se garantiza una base vacía y dedicada.

### A21-04 — Medio — El script puede borrar un contenedor preexistente y depende del contexto Docker

**Evidencia:** [esquema-real.sh](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/scripts/esquema-real.sh:30).

Antes de crear el contenedor, ejecuta `docker rm -f live247-supa-ensayo` sin comprobar quién lo creó. Si ya existía un contenedor con ese nombre, lo elimina. Además, usa el contexto Docker activo y puede requerir descargar la imagen si no está local; por tanto, el comentario “no toca … Supabase real” no queda garantizado por el script frente a un contexto Docker remoto.

**Corrección propuesta:** usar un nombre aleatorio, comprobar etiquetas/propiedad antes de borrar y abortar si el contexto no es local o no fue autorizado. No ejecuté el script.

### A21-05 — Medio — Las comprobaciones de esquema imprimen fallos de permisos sin hacer fallar el script

**Evidencia:** [esquema-real.sh](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/scripts/esquema-real.sh:56).

El script imprime funciones ejecutables por `anon`, tablas legibles por `anon` y restricciones sin validar, pero la condición de éxito solo compara conteos, cero tablas/funciones tras limpieza y nombres de tablas frente a `live247` ([líneas 59–62](/home/andres/.hermes/profiles/liveshopping/cache/scratch/audit-a021/src/scripts/esquema-real.sh:59)). Es posible que muestre anomalías de permisos o restricciones y aun así termine con ✅. Tampoco compara columnas, triggers, vistas ni permisos completos.

**Corrección propuesta:** incluir esas propiedades en las aserciones de salida y comparar un inventario más completo del esquema, no solo conteos y nombres de tablas.

### A21-06 — Bajo — `false` de `retryOutbox` se presenta con un mensaje demasiado específico

**Evidencia:** [route.ts](/home/andres/.hermes/profiles/liveshopping/cache/scratch/a021/src/src/app/api/admin/pedidos/reintentar/route.ts:19), [page.tsx](/home/andres/.hermes/profiles/liveshopping/cache/scratch/a021/src/src/app/admin/page.tsx:60).

`false` ahora incluye el caso esperado de arriendo vigente, además de pedido suprimido, no elegible o inexistente. La interfaz siempre dice “el pedido no tiene un envío cerrado”, lo que no explica que el envío puede estar en curso.

**Corrección propuesta:** mostrar un mensaje neutral como “No se pudo reintentar; el envío puede estar en curso o el pedido ya no admite reintento”, o devolver motivos diferenciados.

### A21-07 — Info — La prueba de A20-02 cubre el caso secuencial, no los casos de borde de la prioridad

**Evidencia:** [a020.integration.test.ts](/home/andres/.hermes/profiles/liveshopping/cache/scratch/a021/src/tests/a020.integration.test.ts:78).

Las pruebas verifican pedidos hermanos secuenciales y un arriendo activo para A20-05, pero no cubren solicitud firmada por WhatsApp, carrera con creación de un pedido hermano, reenvío del pedido solicitado mientras está en vuelo, duplicados pendientes/fallidos ni integración desconectada. Tampoco prueban una migración 23 sobre filas antiguas inválidas y sus posteriores actualizaciones. Las pruebas nuevas no detectarían A21-01 ni A21-02.

**Corrección propuesta:** añadir regresiones para esos escenarios, incluida una base de migración con fila heredada fuera de formato.

## Comprobaciones sin hallazgo

- En una base nueva, el SQL generado coloca `BEGIN` antes de recorrer las migraciones y `COMMIT` después de `NOTIFY`; la lista de subidas excluye `.down.sql` y se ordena lexicográficamente por nombre. No encontré `BEGIN`/`COMMIT` incrustados en las migraciones inspeccionadas.
- `outbox_retry` bloquea primero el pedido, rechaza pedidos suprimidos/no elegibles y actualiza una fila solo si no tiene arriendo vigente. Si no actualiza y ya existe fila, devuelve `false`; si no existe, la inserta en la misma transacción. La clave primaria `store_outbox.order_id` y el bloqueo serializan reintentos concurrentes; `claimOutbox` usa `FOR UPDATE SKIP LOCKED`. La supresión cierra la fila y limpia el arriendo. No encontré un camino normal para reabrir un pedido suprimido.
- `outbox_retry` revoca ejecución a `PUBLIC`, `anon` y `authenticated`, y concede a `service_role`; la tienda Supabase lo invoca por RPC. La memoria también rechaza un arriendo vigente y no reabre pedidos suprimidos.
- El `down` de la migración 23 elimina `orders_code_canonico` y `outbox_retry`, y restaura `suppress_signed` de la 21. No modifica los objetos de A19 que pertenecen a la migración 22.
- En SQL, un error dentro de `suppress_signed` revierte la transacción que incluye `nonce_use`. En memoria, el `catch` quita el nonce, pero no revierte mutaciones anteriores de `suppressSubject`; ante un fallo posterior durante el encolado podría quedar una supresión local sin su cola correspondiente. **A verificar:** no observé una fuente ordinaria de excepción en `enqueueSuppression`, pero no hay rollback equivalente al de PostgreSQL.

| ID | Severidad | Estado |
|---|---|---|
| A21-01 | Alto | Carrera de supresión/encolado confirmada |
| A21-02 | Alto | Riesgo confirmado si hay filas antiguas inválidas |
| A21-03 | Alto | Limpieza de todo `public` confirmada |
| A21-04 | Medio | Borrado por nombre fijo confirmado; contexto remoto depende del entorno |
| A21-05 | Medio | Aserciones incompletas confirmadas |
| A21-06 | Bajo | Mensaje genérico engañoso confirmado |
| A21-07 | Info | Cobertura faltante confirmada |

## No pude comprobar

No ejecuté pruebas, migraciones, SQL, Docker, red ni servidores. Por eso no verifiqué el comportamiento efectivo en PostgreSQL, la atomicidad bajo concurrencia real, las tablas/funciones que trae la imagen Supabase, ni la configuración actual de contextos/contenedores Docker. Tampoco pude inspeccionar `esquema-completo.sql` y `esquema-quitar.sql`, que el paquete indica que no forman parte del diff.