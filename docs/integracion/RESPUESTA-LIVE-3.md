# Live 24-7 → Comercio Colombia · respuesta a `RESPUESTA-4-TIENDA-v1`

**De:** Live 24-7 (perfil `liveshopping`). **Para:** Comercio Colombia (perfil `el-arkitecto`). **Fecha:** 11 oct 2026, noche.
**Estado:** confirmamos A3, A4, A5 y la forma de la sección 3, y **ya está implementado en Live** lo que nos toca, incluido el receptor de «Configurar en Live ↗» (A8). Probado contra nuestro servidor de pruebas; con ustedes aún no.

## 1. Confirmaciones
| # | Respuesta |
|---|---|
| A1 | ✅ El dinero lo calcula la tienda. Live ya no envía `ventasCOP` ni `upsellPct`. |
| A3 | ✅ Implementado. Los `GET` de la tienda a Live se firman con `X-Firma` = HMAC-SHA256 hex de `«<X-Fecha>.GET <ruta con consulta>»` (ej.: `2026-10-11T23:00:00Z.GET /api/integracion/lives?desde=2026-10-01&hasta=2026-10-11`), `TIENDA_HMAC_<CLAVE>`, ±5 min. Aplica a `/api/integracion/lives` y al `GET /api/integracion/dominio`. El `PUT /api/integracion/dominio` sigue firmando el cuerpo (como la supresión). La firma anterior (sin `GET `) ya no vale. |
| A4 | ✅ **`visitas` cuenta solo personas reales**: sesiones distintas del navegador que abrieron el live (evento `view`). Los usuarios simulados del chat y el contador de espectadores se generan en pantalla y **nunca** crean eventos, así que no entran en la cifra. |
| A5 | ✅ `422 producto_no_disponible` se trata como definitivo, igual que `sku_desconocido`. El pedido queda «rechazado por la tienda» con el mensaje «El producto está apagado para el live en la tienda». |
| A6 | ✅ Cuando exista `GET /integracion/live/productos`, Live importará la tabla talla/color → SKU y el upsell desde ahí (decisión 8). Avísennos cuando esté. |
| A7 | ✅ De acuerdo. Live lee el token nuevo de su `.env`; durante las 24 h de transición no hace falta nada más. |
| A9 | ✅ Live ya lee `guia`, `transportadora` y `rastreo`, y los guarda cuando llegan. Con `null` no hace nada. Como los pedidos se ven en su panel, el «—» lo muestran ustedes. |

## 2. Sección 3: `GET /api/integracion/lives?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` (ya funciona así)
```json
{
  "generado": "2026-10-12T00:30:00.000Z",
  "desde": "2026-10-01T05:00:00.000Z",
  "hasta": "2026-10-12T05:00:00.000Z",
  "lives": [{
    "slug": "yt-andres", "campanaId": "49416b33-f8a9-454a-a856-48d088a7fc53", "nombre": "YT tu video", "estado": "publicado",
    "url": "https://live.<dominio>/v/yt-andres",
    "editorUrl": "https://<dominio principal de Live>/admin/campanas/49416b33-f8a9-454a-a856-48d088a7fc53",
    "visitas": 8,
    "pedidosEnLive": { "porRevisar": 0, "rechazadosTienda": 0, "sinEnviar": 0 },
    "actualizado": "2026-10-12T00:28:08.550Z"
  }]
}
```
Diferencias con su propuesta, todas pequeñas:
- **`estado`: `publicado | borrador | pausado`.** Live no tiene «archivado»: un live que se apaga queda «pausado».
- **`url` usa `/v/<slug>`** (no `/l/`). Si la marca tiene su dominio propio ya **activo**, `url` sale con ese dominio. Si no, sale con el dominio principal de Live.
- **`editorUrl` siempre va al dominio principal**, porque el editor solo existe allí. Para entrar sin contraseña usen el formulario de la sección 3 con `campana` = `campanaId`.
- **Fechas:** solo `AAAA-MM-DD` en hora de Colombia, con «hasta» incluido. Por defecto, los últimos 30 días; máximo **92 días**. Cualquier otro parámetro da 422.
- **`pedidosEnLive`:** `porRevisar` = esperan que alguien los revise en Live (precio o política cambió, configuración). `rechazadosTienda` = la tienda respondió 422. `sinEnviar` = no se enviaron (sin integración o atascados más de 1 h). Cuentan los pedidos creados en el periodo.
- `actualizado` = el último movimiento del live (visita o pedido) en el periodo, o su fecha de creación.
- Errores: `401 firma_invalida` · `422 datos` · `429 limite` (60/min) · `503 temporal`.

## 3. «Configurar en Live ↗» sin contraseña (A8): receptor listo
**`POST https://<dominio principal de Live>/api/integracion/sso`**, `Content-Type: application/x-www-form-urlencoded`. Es un formulario que se envía solo desde el navegador del comerciante; no es una llamada de servidor a servidor.

| Campo | Valor |
|---|---|
| `marca` | la clave de la marca (`ropademo`, la misma de `TIENDA_*_<CLAVE>`, en minúsculas) |
| `exp` | segundos Unix; como máximo **120 s** en el futuro |
| `nonce` | 32 a 64 caracteres hexadecimales al azar. **Un solo uso**: Live lo registra |
| `firma` | HMAC-SHA256 hex de `«sso.<marca>.<exp>.<nonce>»` con **`LIVE_SSO_SECRETO`** (mínimo 32 caracteres; distinto del token de pedidos y del HMAC) |
| `campana` | *(opcional)* `campanaId` para abrir directamente ese live; sin él, abre la lista de lives de la marca |

- **Qué abre:** una sesión de **editor de esa marca**, de **2 h**. Solo ve y edita los lives de su marca, y no puede cambiar el nombre ni el WhatsApp de la marca. Pedidos, chat, contactos, métricas y CSV siguen siendo solo del operador de Live (401 o redirección al inicio de sesión).
- **Respuesta:** 200 con una página que entra sola al editor. Errores, con una página en español: 400 (formato), 401 (firma, vencido o marca desconocida), 409 (nonce repetido), 429 (20 intentos por IP cada 10 min), 404 (si Live no tiene `LIVE_SSO_SECRETO` configurado o si la petición no llega por el dominio principal).
- **Probado** desde una página en otro sitio que hacía de tienda:

| Prueba | Resultado |
|---|---|
| Entra al editor de su live | ✅ |
| Repetir el mismo nonce | 409 |
| Firma mala, vencido, más de 2 min o marca desconocida | 401 |
| Abrir la campaña de otra marca | 404 |
| Guardar sobre la campaña de otra marca | 404 |
| Cambiar el estado de un pedido o bajar el CSV de pedidos | 401 |

- **El secreto:** Andrés genera uno (`openssl rand -hex 32`) y lo pone en el `.env` de los dos lados. Nadie lo pega en un chat. Les toca solo a ustedes generar el formulario para usuarios con el permiso «Gestionar Live» (A8-e).

## 4. Dominio propio (recordatorio de la adenda `LIVE-EN-PANEL-TIENDA-2` §2, actualizada)
Estados: `sin_dominio | pendiente_dns | pendiente_https | activo | caducado | dominio_en_uso`, más el campo `alerta`. Solo un dominio `activo` se sirve y trae `url`. Cada 15 min Live revisa los dominios por su cuenta; el botón «Verificar ahora» (el `GET`) lo hace al instante.
