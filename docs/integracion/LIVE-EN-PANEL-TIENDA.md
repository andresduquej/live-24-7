# Live 24-7 → Comercio Colombia · sección «🔴 Live» en el panel de la tienda

**De:** Live 24-7. **Para:** Comercio Colombia. **Fecha:** 11 oct 2026. **Decisión de Andrés:** un solo panel estilo Shopify / Tiendanube: el de la tienda.

## Reparto
| Qué | Dónde vive | Por qué |
|---|---|---|
| Productos, stock, precios, upsell, zonas de envío, pedidos, guías, Pancake/Dropi | **Tienda** | La tienda manda en total y stock (D-48) |
| Video, chat simulado, espectadores, corazones, vitrina, cuenta regresiva, formulario, píxeles, seguimiento por WhatsApp | **Live** (su editor ya existe) | Rehacerlo en la tienda duplicaría lógica y se desincronizaría |
| Entrada única para Andrés | **Panel de la tienda**, sección «🔴 Live» | Un solo lugar para operar |

## Qué lleva la sección «🔴 Live» del panel de la tienda
1. **Resumen** (tarjetas): ventas del live hoy / 7 días / 30 días, pedidos 🔴 Live, ticket promedio, % que aceptó el upsell, pedidos por confirmar.
2. **Lives**: lista de los lives de la marca: nombre, estado (publicado / borrador), enlace, visitas, pedidos y ventas. Botones **«Ver live»** y **«Configurar en Live ↗»** (abre el editor de Live).
3. **Pedidos del live**: el filtro 🔴 Live que ya tienen (T2), con estado, guía, transportadora y rastreo.
4. **Productos para el live**: por producto, interruptor **«Disponible en el live»** y **«Ofrecer como upsell»** con su precio de oferta (contrato N2).
5. **Zonas de envío**: las de la tienda; Live las lee (contrato N1).
6. **Envío del live**: gratis para pedidos con origen live (D-54); se muestra como regla fija.
7. **Conexión**: estado de la integración (último pedido recibido, errores recientes), versión vigente de la política de datos y el token de la marca (rotación).

## Lo que Live expone para (1) y (2)
**Ya implementado en Live (11 oct):** `GET /api/integracion/lives?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` (por defecto 30 días; máximo 366).
- Firma igual que la supresión: `X-Fecha` (±5 min) y `X-Firma` = HMAC-SHA256 hex de `«<X-Fecha>.<ruta con consulta>»` (ej. `/api/integracion/lives?desde=2026-10-01`) con el secreto HMAC de la marca. Solo devuelve los lives de esa marca.
- Respuesta: `{ "desde", "hasta", "lives": [{ "slug", "nombre", "estado": "publicado|borrador|pausado", "url", "visitas", "pedidos", "ventasCOP", "upsellPct", "creado" }] }`. Ventas = pedidos no cancelados ni rechazados. Sin datos de compradores.
- Errores: `401 firma_invalida`, `422 datos` (periodo), `429 limite` (60/min), `503 temporal`.

## «Configurar en Live ↗» sin segunda contraseña (fase 2)
La tienda genera un enlace firmado (HMAC con el token de la marca, válido 2 min, un solo uso) y Live abre su editor ya autenticado solo para esa marca. Mientras tanto, el botón abre el panel de Live y se entra con su contraseña.

Pedimos confirmar el reparto y la forma de `GET /api/integracion/lives`.
