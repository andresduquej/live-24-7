# Requisitos del piloto (v1)

Estado: aprobado por Andrés el 2026-10-09 (D-21). Base: DECISIONES.md y docs/antecedentes/.

## Recorrido del comprador (móvil)

1. Abre la URL de la campaña desde su teléfono.
2. El video arranca silenciado con controles para reproducir y activar sonido; cada sesión nueva empieza en el gancho.
3. Ve el producto y el botón de acción; los comentarios de la marca aparecen sincronizados con el **tiempo del reproductor** (respetan pausa, salto y reinicio), etiquetados como de la marca.
4. Al terminar: aviso "El video terminó", botón **Repetir** y botón **Visitar tienda**.
5. Visitar tienda abre la **landing del producto** del live.
6. En la landing: **formulario** (D-17: nombres completos, teléfono, municipio, departamento, dirección, complemento, producto; correo opcional; pago contra entrega) y/o **botón de WhatsApp** con mensaje prellenado. Cada campaña activa una o ambas opciones.
7. Al enviar el formulario recibe un código de solicitud y puede abrir WhatsApp con el resumen.

## Panel del operador (fundador)

- Marcas, campañas, videos y productos; datos separados por marca.
- Subir video o enlazar ID de YouTube; punto de inicio configurable.
- Comentarios programados por segundo, con nombre personalizado y etiqueta de marca.
- Configurar número de WhatsApp y opciones de la landing por campaña.
- Lista de solicitudes con estado y exportación CSV.
- Informe de análisis IA por video (D-09).

## Medición mínima

Visitas, reproducción iniciada, minutos vistos, clic en Visitar tienda, formulario enviado, clic en WhatsApp. Separar eventos reales de programados.

## Criterios de aceptación (propuestos)

| # | Criterio | Cómo se verifica |
|---|---|---|
| A1 | El recorrido 1–7 funciona en Android e iPhone a 360 px de ancho. | Prueba manual + prueba automatizada en móvil emulado |
| A2 | Los comentarios aparecen en el segundo configurado ±1 s, también tras pausa y salto. | Prueba automatizada |
| A3 | Una marca no ve datos de otra. | Prueba de autorización |
| A4 | El formulario rechaza envíos inválidos y masivos (validación + límite). | Prueba automatizada |
| A5 | Costo mensual estimado con 5.000 visitas ≤ USD 100. | Cálculo con tarifas verificadas + tope de consumo |
| A6 | El análisis IA entrega evidencia con tiempos por fase y no bloquea publicar sin revisión humana. | Prueba con videos reales |
| A7 | Los datos del comprador tienen plazo de conservación y borrado definidos. | Revisión de configuración |

## Fuera del piloto

Autoservicio y cobro a marcas, pasarelas de pago, API pública, otros países, chat público entre compradores, integración Dropi automática (en pausa, D-16).
