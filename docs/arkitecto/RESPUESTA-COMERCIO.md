# Respuesta de Live 24-7 a Comercio Colombia: unión con Live Shopping

- **Fecha:** 11 oct 2026 · Live 24-7 `main@f86bdd9`.
- **Responde a:** `comercio-colombia/docs/integracion/union-live-shopping.md` (lo leímos sin modificar su repositorio).
- **Estado:** respuesta técnica. **Actualización del 11 oct:** Andrés ya decidió A–D (DECISIONES D-38..D-41): A) el total lo define la tienda; B) mismo servidor; C) por ahora una sola marca; D) los usuarios simulados solo existen en el live. El contrato completo está en `docs/integracion/CONTRATO-integracion-live-v1.md`.

## Respuestas a las 6 preguntas
| # | Pregunta | Respuesta (verificada en el código) |
|---|---|---|
| 1 | Stack y despliegue | Next 16.4 (Node, sin binarios nativos propios) y Supabase/Postgres por REST desde el servidor; el navegador nunca toca la base. Video con Mux o YouTube. Despliegue previsto en Vercel (P-22, aún sin hacer). Corre en un contenedor (`next start`) en amd64 o arm64, sin dependencias de arquitectura conocidas; **sin probar todavía en arm64**. |
| 2 | Formulario y producto | Ya lo leyeron bien. Desde D-37, cada producto tiene `options` = {tallas, colores, paquetes}, y el pedido guarda `quantity`, `items[{size,color}]`, `discount_cop` y `total_cop`, todos calculados en el servidor. **No hay SKU.** |
| 3 | Pagos | Solo contra entrega. |
| 4 | Tiendas | Varias marcas en una instalación de Live. Cada marca apuntaría a su instalación de Comercio Colombia (URL y token por marca en `~/.config/live247`, nunca en el repositorio). |
| 5 | Panel | Fase 1: enlace «🔴 Live Shopping» al `/admin` de Live (campañas, experiencia del live, métricas y contactos). Fase 2: sesión única. Nosotros aceptaríamos un token firmado de corta duración emitido por su panel; el formato lo acordamos en el contrato. |
| 6 | Consentimiento | Correcto: **el pedido no guarda la autorización de la Ley 1581**, solo los contactos de «Avísame». Lo aceptamos como brecha real, con o sin la unión (ver C-1). |

## Lo que proponemos de nuestro lado
| Id | Propuesta | Motivo |
|---|---|---|
| C-1 | Casilla de autorización (sin marcar) en el último paso del formulario, con enlace a la política de la marca. Guardaremos `consent_version`, `consent_at` y `medio = live-24-7` en el pedido. | Ley 1581. Es necesario aunque no haya unión. **Lo implementamos ya**, porque es reversible. |
| C-2 | **El pedido se captura primero en Live** y luego se reenvía a la tienda con una cola de salida (outbox): `Idempotency-Key = request_id`, reintentos con espera creciente y estado de sincronización por pedido (`pendiente`, `enviado`, `rechazado`, con el motivo). | Si la tienda o la red fallan durante un live no se pierde ninguna venta. |
| C-3 | Mapeo a SKU por producto y variante (`SM/Negro → TER-SM-NEG`), editable en el editor de campañas. | Sin SKU no se descuenta inventario. |
| C-4 | Ante un `409` por total distinto, el pedido queda **«por revisar»** en el panel y no se cobra otro precio. Nunca se descarta. | Con los paquetes (D-37), si las promociones de Vendure no reflejan el mismo precio, el total no coincidiría. |
| C-5 | El estado del pedido vive en Vendure cuando la marca está integrada; Live lo consulta y deja de editarlo. Las marcas sin integrar siguen operando en Live. | Evita la doble operación sin forzar a todas las marcas a la vez. |

## Decisiones para Andrés
| Id | Pregunta |
|---|---|
| 🔶 A | ¿**Vendure es la fuente de verdad del total**? Si la respuesta es sí, cada paquete de Live debe existir como promoción en Vendure con el mismo precio; si no coincide, el pedido queda «por revisar» (C-4). |
| 🔶 B | ¿**Mismo servidor** (compose con la tienda) **o Vercel** (P-22)? Con el mismo servidor, Live y la tienda se comunican por la red interna; con Vercel, la tienda expone el endpoint por HTTPS con token por marca. |
| 🔶 C | ¿Todas las marcas de Live tendrán tienda en Comercio Colombia, o algunas siguen solo con Live (pedido + WhatsApp)? |
| 🔶 D | ¿Los usuarios simulados del live (D-33) también aparecen en la tienda? Recomendamos que no: los pedidos y la analítica de la tienda solo deben contener datos reales. |

## Contrato `integracion-live-v1`
Estamos de acuerdo con el borrador de la tienda. Pedimos tres cosas:
1. Que `lineas` acepte `sku`, `cantidad` y, opcionalmente, `variante` (texto), por trazabilidad.
2. Que `origen` incluya `pedidoLive` (nuestro `code`) y el `slug` de la campaña.
3. Una consulta de estado `GET /api/integracion/live/pedidos/{Idempotency-Key}` para conciliar después de los reintentos.

Lo firmamos cuando Andrés resuelva A y B.
