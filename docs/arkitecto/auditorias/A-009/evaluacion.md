# A-009 · Evaluación (packs, D-37)
Tres rondas: las dos primeras se cortaron por tiempo; la tercera se hizo con alcance corto. Resultado: 0 críticos, 2 altos, 2 medios y 1 bajo, todos corregidos.

| Hallazgo | Corrección | Verificación |
|---|---|---|
| R1 (parcial) · La base aceptaba variantes basura y descuentos sin paquete | `order_items_ok`, total > 0 y descuento solo si cantidad > 1 | Prueba de integración |
| R2-01 · ALTO · El down convertía los packs en 1 unidad | El down respalda y se niega si hay pedidos abiertos de varias unidades; el up restaura | SQL: se niega, guarda el respaldo y restaura 3 u / $60.000 / 3 variantes |
| R3-01 · ALTO · Precios mal escritos en el editor («60 000» → $60) | Formato estricto, descuento máximo del 70 % y error claro | Prueba con los 4 casos del auditor |
| R3-02 · MEDIO · El total mostrado podía diferir del guardado | El navegador envía `expectedTotalCop`; si no coincide, 409 con «El precio cambió» y botón «Ver la oferta actualizada». La confirmación y el WhatsApp usan la cotización del servidor | API: 201 con el total vigente, 409 si el comprador vio otro precio y 409 si el paquete se retiró |
| R3-03 · MEDIO · Paquetes incoherentes (etiqueta, precio por unidad) | `tierProblem`: el total sube con la cantidad, el precio por unidad no sube y la etiqueta coincide con la cantidad | Prueba |
| R3-04 · BAJO · «59.900,50» se leía como 5.990.050 | Se ignoran los decimales | Revisión de código |
| Paquete retirado con el formulario abierto | 409 `stale` en lugar de 422, sin quedar en bucle | API |
