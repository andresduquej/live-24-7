# A-012 · Evaluación y correcciones (checkout D-43..D-47, D-54/D-55; commit auditado d2cdddc)

Auditor independiente: 9 hallazgos (0 críticos, 1 alto, 4 medios, 4 bajos). Correcciones en la migración 13
(`20261011000013_a012_fixes`, con down probado: sube ×2, baja ×2 y vuelve a subir) y en el código. Regresión: `tests/a012.test.ts`.

| # | Sev. | Decisión | Cómo |
|---|---|---|---|
| A12-01 | Alto | ✅ Corregido | `legalText`: mismo criterio que la base (sin control, 10–700). La política de la tienda se normaliza y, si no cabe, no se usa (aviso en el registro); el editor rechaza textos que con el nombre de la marca pasen de 700; la ruta responde 503 controlado en vez de fallar |
| A12-02 | Medio | ✅ Corregido | La decisión del upsell es una sola (`order_upsell_decline`); no se agrega si la conversión ya salió; la ventana se fija en el pedido (`upsell_until`) |
| A12-03 | Medio | ✅ Corregido | Misma solicitud con otra oferta, total o campaña → 409 y el navegador genera una solicitud nueva; la cotización devuelta sale del pedido guardado. Probado por HTTP: otra campaña → 409 |
| A12-04 | Medio | ✅ Texto por defecto · ⏳ Andrés | El texto por defecto ahora nombra la medición de anuncios con Meta, TikTok y Google (D-57). Las campañas con texto propio deben revisarlo (P-46) |
| A12-05 | Bajo | ✅ Corregido | El formulario envía la huella del texto que mostró; si cambió → 409 y se le muestra el nuevo. Probado por HTTP |
| A12-06 | Bajo | ✅ Corregido | Barrido cada 5 min de pedidos de más de 20 min sin conversión (sin IP ni cookies, que no se guardan) |
| A12-07 | Bajo | ✅ Corregido | En producción, sin `IP_HASH_SALT` no se firman permisos de upsell. El servidor de prueba sí la tiene |
| A12-08 | Medio | ✅ Corregido | Texto secundario del checkout al 70 % (antes 58 %) |
| A12-09 | Bajo | ⏳ Pendiente | Detalles de accesibilidad (errores para lectores de pantalla, foco en la ventana de gracias, selector de color en iOS). El bloqueo del zoom en `/v` es decisión de Andrés (D-51) |

Pruebas: 106/106 en base aislada.
