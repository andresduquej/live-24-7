# A-010 · Evaluación y correcciones (integración Live → tienda, commit auditado a9fc505)

Auditor independiente: 22 hallazgos (0 críticos, 3 altos, 10 medios, 9 bajos). Correcciones en la migración 11
(`20261011000011_a010_fixes`, con down probado) y en el código. Regresión: `tests/a010.integration.test.ts`
(las sondas P1–P4 del auditor, ahora con el resultado correcto esperado).

| # | Sev. | Decisión | Cómo |
|---|---|---|---|
| A10-01 | Alto | ✅ Corregido | `suppress_subject` cierra el envío y borra el cuerpo; al enviarse bien, el cuerpo se borra de Live |
| A10-02 | Alto | ✅ Corregido | Un pedido suprimido no sale: queda «por revisar» y «Reintentar» lo rechaza |
| A10-03 | Alto | ✅ Corregido | `order_add_upsell` se niega si el envío ya tiene cuerpo, está cerrado o arrendado (atómico en la base) |
| A10-04 | Medio | ✅ Corregido | Arriendo de 300 s con dueño (`locked_by`); congelar y cerrar solo por el dueño; se envía el cuerpo guardado |
| A10-05 | Medio | ✅ Corregido | `retry_from`: «Reintentar» da 72 h nuevas |
| A10-06 | Medio | ✅ Corregido | `try/catch` por pedido en la consulta; `totalCOP` acotado |
| A10-07 | Medio | ✅ Corregido | En pedidos integrados el estado es de solo lectura en Live (panel y ruta); la tienda manda (decisión 1) |
| A10-08 | Medio | ✅ Corregido | Sin política de la tienda → 503 «intenta en un momento»; el formulario envía la versión mostrada y si cambió → 409 |
| A10-09 | Medio | ✅ Doc corregido · ⏳ reenvío | RESPUESTA-LIVE §A ya no promete borrar «sesiones» (no guardan datos personales). El reenvío Live → tienda queda pendiente (P-41): hoy Live no recibe solicitudes directas |
| A10-10 | Medio | ✅ Corregido | La supresión borra guía y rastreo, y también los contactos «Avísame» por correo |
| A10-11 | Medio | ✅ Corregido | `suppress_signed`: firma + supresión en una transacción; límite por IP |
| A10-12 | Medio | ✅ Corregido | El down 9 se puede repetir; el up 11 recrea los envíos huérfanos; «Reintentar» crea la fila si falta |
| A10-13 | Medio | ✅ Corregido | Se encola según `brands.store_key` (base), no según el entorno; sin token → «revisar configuración» |
| A10-14 | Bajo | ✅ Corregido | 1 s entre envíos de la misma marca |
| A10-15 | Bajo | ⚠️ Riesgo aceptado | El SKU se toma del catálogo al enviar (0–16 min tras el pedido). Mitigación: no cambiar SKU con pedidos en cola |
| A10-16 | Bajo | ✅ Corregido | «Enviar ahora» en configuración; no se ofrece en suprimidos; la ruta valida el estado |
| A10-17 | Bajo | ✅ Corregido | 404 de la tienda → «por revisar» con aviso |
| A10-18 | Bajo | ✅ Corregido | `redirect: "error"`; http solo a hosts internos |
| A10-19 | Bajo | ⏳ Confirmar | Live genera UUID v4; se pide a la tienda aceptar cualquier UUID o se restringe (P-41) |
| A10-20 | Bajo | ✅ Corregido | Pedidos borrados no salen |
| A10-21 | Bajo | ✅ Corregido | Ids validados en los métodos internos |
| A10-22 | Bajo | ⏳ Tienda | Pedir por escrito la aceptación de la desviación B1 y el margen de 24 h (RESPUESTA-LIVE §G) |

Pruebas: 95/95; `db-local check` 24/24 denegados.
