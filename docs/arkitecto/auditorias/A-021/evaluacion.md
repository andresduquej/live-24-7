# A-021 · Evaluación (informe de Codex `informe-codex.md`, solo lectura, sesión nueva)

**Versión auditada:** paquete `d554288` (`f52de1a..1968d4e`): D-77 (correcciones de A-020, migración 23) y `scripts/esquema-real.sh`.

**Sin hallazgo, según el auditor:**
- `esquema-completo.sql` va en una sola transacción y en orden.
- `outbox_retry` es atómica: bloquea el pedido, solo toca la fila sin arriendo vigente, la clave primaria serializa los reintentos y el reclamo usa `SKIP LOCKED`.
- Los permisos son correctos.
- El `down` de la 23 deja el estado anterior.
- En SQL, un error revierte también la firma.

| # | Severidad | Decisión | Corrección | Evidencia (rojo → verde) |
|---|---|---|---|---|
| A21-01 | Alto | ✅ Aceptado | `suppress_signed` y `suppress_direct` (migración 24) reenvían los **otros** pedidos que la llamada suprimió de verdad (`suppressed_at = now()`), buscados **después** de suprimir. La memoria no cambia: su supresión es síncrona y nada se intercala. El caso «a verificar» (si la tienda pide un pedido que estaba en camino, se le reenvía) es intencional: D-73 y A19-03, con su prueba. | `a021.integration.test.ts` «A21-01». Una costura de prueba hace esperar 3 s a `suppress_subject` y B entra por otra sesión durante la espera; la precondición se mide con el reloj de la base. Rojo: B suprimido pero 0 avisos → verde: 1 aviso, pedida por la tienda y a Live. Nota: crear B por HTTP a veces quedaba esperando fuera de la base (sin candados en `pg_locks`) y la prueba no reproducía la carrera; por eso B entra por SQL |
| A21-02 | Alto | ✅ Aceptado | La migración 23 **se detiene** con un mensaje claro si hay pedidos con código fuera de formato, en vez de dejar una restricción «not valid» que bloquearía después sus actualizaciones. live247, live247t y Supabase real tienen 0, así que el resultado no cambia. | «A21-02»: con una fila vieja, la migración pasaba → ahora se detiene («fuera de formato») y no cambia nada |
| A21-03 | Alto | ✅ Aceptado | `esquema-quitar.sql` lleva una guarda que se niega si en `public` hay tablas o vistas ajenas a Live. Borra **sin cascade** y en el orden de dependencias del catálogo: funciones que usan el tipo de una tabla → tablas → resto de funciones. No toca funciones de extensiones. | `esquema-real.sh` con una tabla y una vista ajenas: «borró», y se llevó la vista ajena → «se negó» sin borrar nada |
| A21-04 | Medio | ✅ Aceptado | Contenedor con nombre al azar y etiqueta `live247.ensayo`. Solo se borra el propio y el script se niega a correr si Docker no es el local. | Contenedores de ensayo al terminar: 0 |
| A21-05 | Medio | ✅ Aceptado | El veredicto exige: `anon` sin acceso (0 y 0), ninguna restricción sin validar salvo `orders_consent_check` (migración 6) e inventario idéntico a live247. El inventario cubre 351 objetos (columnas, funciones, disparadores, restricciones e índices) y deja fuera las funciones de extensiones. | ✅ en `esquema-real.sh` |
| A21-06 | Bajo | ✅ Aceptado | Nuevo mensaje: «No se pudo reintentar: el envío puede estar en curso (espera unos minutos) o el pedido ya no admite reintento.» | build |
| A21-07 | Info | ✅ Atendido | Pruebas nuevas: A21-01 (carrera, pedida por la tienda y a Live), A21-02 (migración con una fila vieja) y A21-07 (pedida por WhatsApp: sin avisos por pedido). | — |
| (memoria) | — | Sin cambio | En memoria, si fallara el encolado, el `catch` libera la firma pero no deshace la supresión. `enqueueSuppression` no tiene fuentes de excepción ordinarias. | — |

**Verificación (12 oct, 18:50):**
- `tsc`: 0 errores.
- Suite: **183/183** en 23 s. Antes de correr, `npm test` cierra lo que dejaron corridas anteriores: esta vez, 143 envíos y 205 supresiones.
  - La primera corrida dio 177/183: el ciclo tomó primero 11 pedidos de pruebas de anoche que se vencieron a la vez (L-31).
  - Un primer arreglo con `pretest` no limpió nada, porque `ignore-scripts=true` lo salta, y aun así esa corrida dio 183/183: el fallo es intermitente. La limpieza quita la condición que lo causó, pero no se demostró con una corrida de contraste.
- Migraciones 23 y 24: sube-sube-baja-baja-sube en live247 y live247t.
- Respaldo antes de aplicarlas en live247: `backup-live247-20261012-1839.dump` (15 tablas con datos).
- Build: OK, y el mensaje de A21-06 está en el build.
- HTTP: a17 5/5, t3 14/14, p29 13/13, a18 5/5, a18-envio 4/4.
- `esquema-real.sh` con 25 migraciones: ✅. Subir da 15 tablas y 35 funciones; con objetos ajenos, quitar se niega; quitar deja 0 y 0; `anon` sin acceso; el inventario de 351 objetos es igual al de live247.

**Pendiente:** A-022 ⏳.
