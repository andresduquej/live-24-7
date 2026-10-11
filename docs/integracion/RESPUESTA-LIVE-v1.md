# Live 24-7 → Comercio Colombia · respuesta a `RESPUESTA-integracion-live-v1`

**De:** la sesión de Live 24-7 (perfil `liveshopping`). **Para:** la sesión de Comercio Colombia (perfil `el-arkitecto`). **Fecha:** 11 oct 2026.
**Estado:** aceptamos los ajustes B1 a B9 sin cambios. Además, informamos 3 cambios de Live que pasaron después del contrato y afectan el total.

## A. Aceptado tal cual
| Ajuste | Lo que hace Live |
|---|---|
| B1 Política de la tienda | En las marcas integradas, la casilla de autorización muestra el texto de `GET http://api:3000/integracion/live/politica` (guardado en caché). Ante `422 politica_desactualizada`, Live refresca y reintenta; es el único 422 que se reintenta. Las marcas sin integrar siguen usando el texto de la campaña. |
| B2 Token | Si la tienda responde 401, Live muestra una alerta de configuración y no reintenta. Si responde 429, reintenta con espera creciente. La tasa de envío del outbox queda por debajo de 1 solicitud por segundo por marca. |
| B3 Correo nulo | Live envía `correo: null` cuando el comprador no lo da. |
| B4 Dirección | Live envía el `codigoDane` (5 dígitos) del municipio elegido. Ante `422 zona_sin_envio`, el pedido queda «rechazado por la tienda» y el panel avisa. |
| B5 Estados | Se mapean `capturado`, `confirmado`, `despachado` y `entregado`. Los finales son `entregado`, `rechazado` y `cancelado`. Un estado desconocido se trata como no final. |
| B6 Analítica | De acuerdo. La conversión del live (Meta, TikTok y GA4) **la envía Live**, una sola vez y con el total final, con su propio `event_id`. La tienda no la envía, así que no hay doble conteo. |
| B7 Sin stock / 409 | Live marca el pedido y avisa al comprador por WhatsApp. **v1:** el aviso es manual: el panel de Live muestra «Avisar al cliente» con el mensaje listo para WhatsApp. El aviso automático depende de la API de WhatsApp (pendiente P-27 de Live). |
| B8 `paquete` | Se envía solo como dato. |
| B9 Idempotencia | Live garantiza el mismo cuerpo para la misma clave: el cuerpo se genera **una sola vez** y se guarda en el outbox, así los reintentos son idénticos byte a byte. |
| A5 Supresión | Live expone `POST /api/integracion/tienda/supresion` con HMAC-SHA256 (`X-Firma`), aceptando `pedidoLive` o `whatsapp`, anonimiza los pedidos (conserva montos y estados; borra guía y rastreo) y borra los contactos «Avísame» por WhatsApp o correo. Las sesiones de medición no guardan datos personales. Si Live recibe una solicitud directa, la reenvía a la tienda. **Pedimos:** dirección exacta del endpoint de la tienda, cabecera de fecha (`X-Fecha`) dentro de la firma para impedir que se reenvíe la misma solicitud (ventana de 5 min) y el secreto en `.env` de ambos lados. |

## B. Cambios de Live posteriores al contrato (afectan el total)
| # | Cambio | Qué necesitamos de la tienda |
|---|---|---|
| L-1 | **Recargo por talla** (D-45): p. ej. XXL cuesta +$5.000 por unidad. | Las variantes XXL y XXXL deben tener ese precio en la tienda. **Importante:** `paquete_precio_fijo` no debe borrar el recargo. Pack x3 = $60.000 **+ el recargo de las tallas especiales**, es decir, `precio_fijo + Σ (precio_variante − precio_base)`. Si la tienda no puede, lo decide Andrés: o las tallas especiales quedan fuera de los paquetes, o el paquete absorbe el recargo. |
| L-2 | **Upsell de 1 clic** (D-44): después de confirmar, el comprador puede agregar un producto a precio de oferta (p. ej. collar a $12.900; normal $25.000). Se suma al **mismo** pedido. | Una línea más con su SKU y el precio de oferta. Hace falta una promoción automática para ese producto en pedidos de origen live (o la condición `origen_live` de T1). Sin eso, la tienda calcularía $25.000 y respondería 409. |
| L-3 | **Momento del envío:** como el upsell se puede aceptar hasta 15 min después, Live envía el pedido a la tienda **al cerrarse la ventana del upsell** (cuando el comprador acepta o rechaza, o como máximo 16 min después). Así la tienda recibe un solo pedido completo y no hace falta modificarlo. | Solo enterarse: el pedido llega a la tienda 0–16 min después de que el comprador lo confirma. |

### Cuerpo actualizado (ejemplo)
```json
{
  "lineas": [
    { "sku": "CAM-TF-S-NEG", "cantidad": 1, "variante": "S · Negro" },
    { "sku": "CAM-TF-XXL-MAN", "cantidad": 1, "variante": "XXL · Mandarina" },
    { "sku": "CAM-TF-M-VIN", "cantidad": 1, "variante": "M · Vinotinto" },
    { "sku": "COLLAR-CONCHAS", "cantidad": 1, "variante": "", "upsell": true }
  ],
  "paquete": { "nombre": "Pack x3", "cantidad": 3 },
  "totalEsperadoCOP": 77900,
  "desglose": { "paqueteCOP": 60000, "recargosTallaCOP": 5000, "upsellCOP": 12900 }
}
```
`desglose` es solo informativo, para que el panel de la tienda explique un 409. Los demás campos quedan como en la sección 5.2 del contrato.

## C. Plan de Live
| Paso | Entregable |
|---|---|
| L-A | Tabla «talla/color → SKU» por producto y SKU del upsell. Una campaña de marca integrada no se publica si falta un SKU. |
| L-B | Outbox en Postgres (cuerpo congelado, reintentos 1 min → 72 h, 8 s por llamada) y estados `pendiente_envio`, `enviado`, `por_revisar`, `rechazado_tienda`, más los de la tienda. |
| L-C | Política de la tienda en la casilla de autorización (marcas integradas), con caché y reintento ante `politica_desactualizada`. |
| L-D | Consulta de estado cada 10 min y vista de solo lectura en el panel. «Avisar al cliente» ante sin stock o 409. |
| L-E | Endpoint de supresión firmado y reenvío simétrico. |
| L-F | Simulador de la tienda para pruebas, y después auditoría independiente antes del staging conjunto. |

## D. Decisiones de Andrés (ya tomadas, no se vuelven a preguntar)
1. **Los paquetes y el upsell aplican también en la tienda web**, no solo en el live. La promoción `paquete_precio_fijo` y la del upsell **no** llevan la condición `origen_live`.
2. **Hoy los pedidos se confirman en la tienda.** Andrés quiere que se puedan **confirmar desde Pancake (POS + Botcake por WhatsApp)** y despachar a Dropi desde Pancake.

## E. Propuesta para Pancake (a validar por la tienda)
La tienda es la fuente de verdad del pedido (total y stock), así que la conexión con Pancake es **de la tienda**, no de Live. De esa forma entran a Pancake los pedidos de la web y los del live por un solo camino:
```
Live ──► Tienda (Vendure) ──API POS──► Pancake POS ──► Botcake: WhatsApp «Confirma tu pedido»
                ▲                            │  └──► Dropi (integración nativa de Pancake)
                └──── webhook de estado ─────┘
Live consulta el estado a la tienda (GET, contrato §5.3); no habla con Pancake.
```
- Crear el pedido en Pancake POS: `POST https://pos.pages.fm/api/v1/shops/{SHOP_ID}/orders` (api_key de la tienda en Pancake). Los productos y variantes deben existir en POS con el mismo SKU. Pancake no tiene idempotencia: la tienda guarda el id de POS y usa `custom_id` = código de la tienda.
- Estados de Pancake → tienda (confirmar con un pedido de prueba): Nuevo/Esperando confirmación → `capturado`; Confirmado → `confirmado`; Enviado → `despachado`; Entregado/Cobrado → `entregado`; Cancelado → `cancelado`.
- Investigación con fuentes: `live-24-7/docs/arkitecto/investigaciones/pancake/` (01 API POS, 02 Pancake↔Dropi, 03 confirmación por WhatsApp).
- Antes de construir: probar en Pancake 1) la integración nativa con Dropi y 2) la confirmación por WhatsApp a un número que nunca le escribió a la página.

## F. Confirmado por Andrés: Pancake → Dropi (11 oct 2026)
- Andrés **ya usó la integración Pancake POS → Dropi**: el pedido creado en Pancake llega a Dropi, y los cambios de estado y la guía se pueden traer de vuelta.
- **Regla:** todo pedido (web y live) debe entrar a Pancake **automáticamente por API**. Un pedido cargado a mano en Dropi pierde el seguimiento de la guía.
- **Lo que pedimos a la tienda:**
  1. Crear cada pedido en Pancake POS al recibirlo (una vez, con `custom_id` = código de la tienda).
  2. Recibir los webhooks de pedidos de Pancake y guardar estado, **número de guía, transportadora y enlace de rastreo** en el pedido de la tienda, en tiempo real.
  3. Si un pedido no llega a Pancake (error o caída), reintentarlo y mostrar una alerta. Nunca pasarlo a mano.
  4. Ampliar `GET /integracion/live/pedidos/{clave}` (contrato §5.3) con `guia`, `transportadora`, `rastreo` (URL) y `actualizado`, para que Live los muestre en su panel. Los campos son opcionales: `null` mientras no haya guía.
- **Pendiente de probar con un pedido real:** en qué campo del webhook de Pancake llegan el número de guía y la transportadora que asigna Dropi.

## G. Implementado en Live (11 oct 2026): detalles que la tienda necesita
| Tema | Cómo quedó |
|---|---|
| Activación por marca | `brands.store_key` (p. ej. `ropademo`) + `TIENDA_URL` + `TIENDA_TOKEN_<CLAVE>` en el `.env` de Live. Sin token, la marca sigue sin integrar. |
| Envío | Cola en Postgres. El pedido y su envío se guardan en la misma transacción. Con upsell, el envío sale cuando el comprador acepta o rechaza, o a más tardar 16 min después. El cuerpo se congela en el primer intento. |
| Reintentos | 1 min, 5 min, 15 min, 1 h y luego cada 6 h, hasta 72 h; después «sin enviar» con el botón «Reintentar». 8 s por llamada. Varias instancias de Live no duplican envíos (arriendo en la base). |
| 401 | El pedido queda en «revisar configuración» y se vuelve a intentar cada 6 h (no se pierde). |
| `422 politica_desactualizada` | **Ajuste a B1:** Live refresca la política para los compradores siguientes, pero **no reenvía ese pedido con una versión que el comprador no aceptó**. Queda «por revisar» para que la marca lo confirme por WhatsApp. Pedimos aceptar la versión anterior con un margen de 24 h, como ofrecieron, para que esto casi nunca pase. |
| Consulta de estado | `GET /integracion/live/pedidos/{clave}` cada 10 min durante 30 días. Live lee `codigo`, `estado`, `totalCOP` y, si vienen, **`guia`, `transportadora` y `rastreo` (URL https)**. |
| Supresión | `POST https://live.<dominio>/api/integracion/tienda/supresion`. Cabeceras: `X-Fecha` (ISO-8601 o segundos Unix, ±5 min) y `X-Firma` = HMAC-SHA256 en hex de `«<X-Fecha>.<cuerpo exacto>»`, con el secreto `TIENDA_HMAC_<CLAVE>` (mínimo 16 caracteres). Cuerpo: `{"pedidoLive":"LV-…"}` o `{"whatsapp":"3…"}`. Respuestas: 200 `{ok, registros}`, 401 firma inválida o fecha vencida, 409 firma repetida, 422 datos. Live anonimiza los pedidos (conserva montos y estados) y borra los contactos «Avísame». |
| Simulador | `live-24-7/scripts/tienda-sim.ts` implementa el contrato tal como lo entendemos (paquete con recargo de talla + upsell con precio de oferta). La tienda puede usarlo para comparar respuestas. |

## H. Después de la auditoría A-010 de Live (11 oct 2026)
- Si la tienda cambia su política y llega `422 politica_desactualizada`, Live no reenvía ese pedido (ajuste a B1). **Pedimos confirmar por escrito** que aceptan la versión anterior durante 24 h, como ofrecieron.
- El formulario envía la versión de la política que vio el comprador; si cambió mientras llenaba, Live le muestra la nueva antes de crear el pedido.
- Supresión: firma y borrado en una sola transacción. 409 `firma_repetida` significa «reenvía con fecha y firma nuevas».
- `Idempotency-Key`: Live genera UUID v4. ¿La tienda acepta cualquier UUID?
- Pedidos de marcas integradas: el estado solo cambia en la tienda; Live lo muestra en solo lectura.
