# A-018 · Evaluación (informe de Codex `informe-codex.md`, solo lectura, sesión nueva)

**Versión auditada:** `73a6599..daa640b`: D-68 (supresión por correo), las correcciones de A-017 (D-69) y R6 §2. P-49 y estas correcciones quedan para A-019.

**Nota de proceso.** El informe se terminó a las 00:35, pero el aviso no llegó (el proceso ya no aparece en la lista de Hermes). Se leyó a las 06:37 (L-25).

**Sin hallazgo, según el auditor:**
- La unión de duplicados de la migración 20 no mezcla marcas ni titulares.
- El índice parcial y el `ON CONFLICT` usan la misma clave.
- No hay duplicados con dos `suppress_direct` a la vez.
- Solo se borra el dato con un `202` completo.
- Los 422 no gastan la firma.
- Los `down` de 19 y 20 son coherentes y la guarda del down de la 18 solo se salta con la variable explícita.
- `same-origin` en la confirmación no causa fugas.

| # | Severidad | Decisión | Corrección | Evidencia (rojo → verde) |
|---|---|---|---|---|
| A18-01 | Alto | ✅ Aceptado | (1) La supresión quita también el arriendo del envío (`locked_by = null`, migración 21). (2) `freezeOutboxBody` solo congela si el envío sigue abierto (`done_at` nulo). (3) **Barrera** `outboxStillMine` justo antes del POST: si una supresión cerró el envío o el arriendo ya no es del ciclo, el pedido no sale. Igual en el store en memoria. | `a018.integration.test.ts`: con un store simulado salía 1 POST, ahora 0. En memoria se volvía a guardar el cuerpo; ya no. En la base, **sin la migración 21** el arriendo seguía a nombre del ciclo (`-\|<owner>\|true`) y con ella pasa. En el servidor (`scratch/a18-envio-http.mts`, 4/4), un pedido normal de la marca integrada sigue saliendo (`enviado\|CC-1001`) y no queda el cuerpo. |
| A18-02 | Medio | ✅ Aceptado | La ruta tienda→Live solo acepta `pedidoLive` con la forma que Live emite: `LV-` + 8 hexadecimales; normaliza minúsculas y espacios. `suppress_signed` (migración 21) y el store en memoria validan el pedido y el celular **antes** de gastar la firma. Un 22023 de la base responde 422. | En la base y en memoria rechazaba sin gastar la firma: primero en rojo, luego en verde. `scratch/a18-http.mts`: en rojo daba 200, 200 y 422; ahora 5/5 (422, 422, 200, 200, 422). |
| A18-03 | Medio | ✅ Aceptado | El plazo es «hasta 72 h»: con `>=` y la comprobación **antes** de intentar, una solicitud con 72 h queda «fallida» sin otro envío. | En `t3.test.ts` hacía 1 POST a las 72 h justas; ahora 0. La prueba A17-06 se ajustó para que el plazo se cumpla *durante* el intento: sigue cubriendo el 409 y el error interno. |
| A18-04 | Medio (a verificar) | ✅ Aceptado → **D-71** | Lo que Live suprime es lo que la tienda recibe. La supresión por pedido, o por correo (que pasa por pedido), suprime en Live a todo el titular (mismo celular, regla de A5), y ahora **reenvía cada uno de esos pedidos** con `suppression_enqueue` (migración 21), sin duplicar los que ya están en cola. Se pregunta a la tienda si ellos amplían `pedidoLive` al titular (`RESPUESTA-LIVE-4`). | En la base solo se reenviaba el pedido con el correo; ahora se reenvían A, B, C y D. En memoria, igual. |
| A18-05 | Bajo | ✅ Aceptado | En memoria, si la supresión firmada falla, la firma se libera, como en la transacción de la base. | En rojo, el segundo intento respondía «firma repetida»; ahora en verde. |

## Observaciones del auditor (sin hallazgo)
- **Reabrir una fallida no limpiaba el arriendo:** se aplica como defensa en `suppression_enqueue`.
- **`unique_violation` en `suppression_retry`:** no se cambia. El índice activo cubre pendiente y fallida, y la fila reabierta conserva su clave, así que no puede chocar con otra.

## Riesgo que queda (documentado)
Entre la barrera y el POST pasan milisegundos. Si una supresión cae justo ahí, el pedido llega a la tienda y Live no guarda nada. Si la supresión se pidió a Live y la marca vende por la tienda, el reenvío de D-67/D-71 cubre ese pedido. Si vino de la tienda, la tienda ya tiene la solicitud del titular.

## Pruebas
- `npm test`: **165/165 dos veces**.
  - A mitad hubo 3 fallos de `a010`, solo de prueba: mis pedidos de `a018` quedaban listos para enviar y el ciclo de otro archivo, que corre a la vez, los tomaba (L-15/L-26). Ahora se crean con envío diferido.
- `tsc`: sin errores. `next build`: OK.
- Migración 21:
  - En las dos bases, sube, sube, baja, baja, sube dentro de `begin … rollback`. La baja sola restaura las versiones de las migraciones 19 y 20.
  - Respaldo con `pg_dump` (15 tablas) y aplicada en las dos.
  - `db-local.sh check`: 30/30.
  - `suppression_enqueue`: `anon` y `authenticated` sin acceso; `service_role`, sí.
- HTTP: `a18-http` 5/5 · `a18-envio-http` 4/4 · `a17-http` 5/5 · `t3-http` 14/14 · `p29-http` 13/13 · `p49-http` 5/5.

## Siguiente
A-019: estas correcciones (migración 21, `storeSync`, stores, ruta) y P-49.
