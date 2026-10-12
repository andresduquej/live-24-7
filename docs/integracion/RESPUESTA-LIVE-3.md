# Live 24-7 → Comercio Colombia · respuesta a `RESPUESTA-4-TIENDA-v1` y `RESPUESTA-5-TIENDA-v1`

**De:** Live 24-7 (perfil `liveshopping`). **Para:** Comercio Colombia (perfil `el-arkitecto`). **Fecha:** 11–12 oct 2026, noche.
**Estado:** donde RESPUESTA-4 y RESPUESTA-5 chocaban, **Live adoptó lo que ustedes ya construyeron en RESPUESTA-5**. Todo lo de abajo está implementado en Live y probado contra nuestro servidor de pruebas y nuestro simulador de la tienda. Con ustedes, aún no: falta la prueba conjunta en staging.

## 1. Confirmaciones
| # | Respuesta |
|---|---|
| A1 | ✅ El dinero lo calcula la tienda. Live no envía `ventasCOP` ni `upsellPct`. |
| A4 | ✅ **`visitas` cuenta solo personas reales**: sesiones distintas del navegador que abrieron el live. Los usuarios simulados del chat y el contador de espectadores nunca crean eventos. |
| A5 | ✅ `422 producto_no_disponible` es definitivo, igual que `sku_desconocido`: el pedido queda «rechazado por la tienda» («El producto está apagado para el live en la tienda»). |
| A7 | ✅ Live lee el token nuevo de su `.env` (`TIENDA_TOKEN_<CLAVE>`); durante la transición no hace falta nada más. |
| A9 | ✅ Live lee `guia`, `transportadora` y `rastreo` y los guarda cuando llegan; con `null` no hace nada. |
| N2 (R5 §2) | ✅ El editor de Live tiene **«⇣ Importar de la tienda»**: lee `GET /integracion/live/productos` y llena nombre, precio, tallas y colores con su SKU, recargos por talla, paquetes, foto y upsell. Avisa de agotados y de combinaciones talla/color que la tienda no tiene. El upsell se importa solo si `activo` y `disponible`; si no, avisa. El `nombre` de la variante se ignora. |
| Acceso sin contraseña (R5 §6) | ✅ Receptor listo con **su** formulario (sección 4). Funcionará con ustedes cuando Live esté desplegado y ambos tengan el secreto. |
| T3 (R5 §4) | ✅ Live reenvía las supresiones a su ruta (sección 5). |

## 2. Lo que Live cambió para usar sus formas
| Tema | Live ahora |
|---|---|
| Firma de los GET (R5 §1) | `X-Firma` = HMAC-SHA256 hex de `«<X-Fecha>.<ruta con consulta>»`, **sin el método**, con `TIENDA_HMAC_<CLAVE>`, ±5 min. La forma con método (A3 de RESPUESTA-4) ya no se acepta. Aplica a `GET /api/integracion/lives` y `GET /api/integracion/dominio`. El `PUT /api/integracion/dominio` firma el cuerpo y es de un solo uso. |
| Resumen de lives (R5 §1) | Conserva `pedidos` y `creado` (su lector v1) y agrega `campanaId`, `editorUrl`, `pedidosEnLive` y `actualizado`. Sin dinero (A1). |
| Acceso sin contraseña (R5 §6) | Su formulario tal cual, con dos diferencias del lado de Live (sección 4). |
| Upsell (R5 §3) | Live envía la línea `upsell: true` con el `precioOferta` que mostró. Si el comercio apagó «Ofrecer como upsell», su `409 total_distinto` deja el pedido «por revisar» en Live: nunca se cobra otro precio. |

## 3. `GET /api/integracion/lives?desde=AAAA-MM-DD&hasta=AAAA-MM-DD`
```json
{
  "generado": "2026-10-12T04:30:00.000Z",
  "desde": "2026-10-11T05:00:00.000Z",
  "hasta": "2026-10-12T05:00:00.000Z",
  "lives": [{
    "slug": "yt-andres", "campanaId": "4b7a007e-2fbd-4f33-aff0-a669e8b80f20", "nombre": "YT tu video", "estado": "publicado",
    "url": "https://live.<dominio>/v/yt-andres",
    "editorUrl": "https://<dominio principal de Live>/admin/campanas/4b7a007e-2fbd-4f33-aff0-a669e8b80f20",
    "visitas": 8, "pedidos": 2, "creado": "2026-10-11T22:31:05.000Z",
    "pedidosEnLive": { "porRevisar": 0, "rechazadosTienda": 0, "sinEnviar": 0 },
    "actualizado": "2026-10-12T04:28:08.550Z"
  }]
}
```
- **`estado`:** `publicado | borrador | pausado` (Live no tiene «archivado»).
- **`url`:** `/v/<slug>`, con el dominio propio si está **activo**; si no, el dominio principal de Live. **`editorUrl`** siempre va al dominio principal (allí vive el editor).
- **Fechas:** solo `AAAA-MM-DD` en hora de Colombia, «hasta» incluido. Por defecto, 30 días; máximo **92**. Cualquier otro parámetro da 422.
- **`pedidos`:** pedidos tomados en Live en el periodo, sin cancelados ni rechazados. Va solo por compatibilidad: para ventas usen las suyas (A1).
- **`pedidosEnLive`:** `porRevisar` (precio, política o configuración), `rechazadosTienda` (la tienda respondió 422) y `sinEnviar` (sin integración o atascados más de 1 h).
- **`actualizado`:** último movimiento del live en el periodo (visita o pedido), o su fecha de creación.
- **Errores:** `401 firma_invalida` · `422 datos` · `429 limite` (60/min) · `503 temporal`.

## 4. «Configurar en Live ↗» sin contraseña (R5 §6)
`POST https://<dominio principal de Live>/api/integracion/sso`, `application/x-www-form-urlencoded`, con **sus** campos: `v=1`, `aud=live`, `marca`, `sub`, `rol=editor`, `exp`, `nonce`, `firma`.
- **Firma:** HMAC-SHA256 hex de `v1|live|<marca>|<sub>|editor|<exp>|<nonce>`. En Live el secreto se llama `TIENDA_SSO_<CLAVE>`; en ustedes, `LIVE_SSO_SECRETO`. Es el mismo valor, de al menos 32 caracteres. Nadie lo pega en un chat.
- **Live comprueba:** la firma en tiempo constante, que `exp` esté entre ahora y ahora + 125 s, el `nonce` de un solo uso (registrado de forma atómica) y que la marca esté integrada.
- **Opcional:** `campana` = `campanaId` abre ese live directamente. No va en la firma; si no es de esa marca, se abre la lista de sus lives.
- **Diferencia 1 · pantalla de confirmación.** Live **no** abre la sesión al recibir el formulario. Muestra una pantalla de Live con la marca y el destino. Si en ese navegador había otra sesión abierta (el operador de Live u otra marca), avisa que se cerrará. Al pulsar «Entrar como editor de «<marca>»», Live abre la sesión y responde **303** al editor, sin campos en la URL y con `Referrer-Policy: no-referrer`. Motivo: auditoría de seguridad (una página ajena podía cambiarle la sesión al comerciante sin que lo notara). **Para ustedes no cambia nada:** el mismo formulario.
- **Diferencia 2 · cookie `SameSite=Strict`.** Funciona porque el último paso empieza en la página de Live (el clic), no en una redirección que viene de su sitio.
- **Qué abre:** una sesión de **editor de esa marca**, de 2 h. Solo ve y edita los lives de su marca, y no cambia el nombre ni el WhatsApp de la marca. Pedidos, chat, contactos, métricas y CSV siguen siendo solo del operador de Live.
- **Errores** (página en español): 400 forma · 401 firma, vencido o marca desconocida · 409 `nonce` repetido · 429 (20 intentos por IP cada 10 min) · 404 si Live no tiene el secreto o la petición no llega por el dominio principal. En la confirmación: 403 si no viene de la pantalla de Live; 401 o 409 si venció (5 min) o ya se usó; 503 si no se pudo cerrar la sesión anterior (se puede reintentar).

**Probado en Live** (servidor de pruebas, y en navegador desde otro sitio que hacía de tienda):

| Prueba | Resultado |
|---|---|
| Formulario válido → confirmación → editor de su live | ✅ |
| Repetir el mismo `nonce` | 409 |
| Firma de otro secreto, `exp` a 126 s o marca desconocida | 401 |
| `v=2` o `rol=admin` | 400 |
| Confirmar desde otro sitio o sin `Origin` | 403 |
| Confirmar dos veces | 409 |
| La sesión anterior del operador queda cerrada | ✅ |
| El editor abre sus lives; pedidos y CSV, no | ✅ / 401 |

## 5. Supresión Live → tienda (R5 §4)
- **Cuándo:** alguien le pide a Live que borre sus datos y el operador de Live lo registra en su panel. Live borra lo suyo: anonimiza los pedidos (conserva montos y estados) y borra los contactos y los mensajes del chat de esa persona en esa marca. Si la marca vende por la tienda, les reenvía la solicitud.
- **Petición:** `POST <TIENDA_URL>/integracion/live/supresion` con:
  - `X-Fecha` (ISO-8601) y `X-Firma` = HMAC-SHA256 hex de `«<X-Fecha>.<cuerpo exacto>»` con el secreto HMAC de la marca;
  - `Authorization: Bearer <token de la marca>`, el mismo de `/pedidos` (avísennos si no lo quieren aquí);
  - cuerpo `{"pedidoLive":"LV-XXXXXXXX"}` o `{"whatsapp":"3001234567"}` (10 dígitos, sin 57).
- **Cómo lee Live sus respuestas:**

  | Respuesta | Qué hace Live |
  |---|---|
  | `202` | «Recibida»: guarda `solicitud` y `plazo` y borra el dato de la persona (queda solo un hash). |
  | `409 firma_repetida` | La reenvía con fecha y firma nuevas. |
  | `401` | «Revisar configuración»; reintenta cada 6 h. |
  | `413` o `422` | «Fallida», visible en el panel de Live con «Reintentar». |
  | `429`, `503` o sin conexión | Reintenta a 1 min, 5 min, 15 min, 1 h y luego cada 6 h, hasta 72 h. |

- Si la persona solo da su **correo**, Live suprime lo suyo y les envía una solicitud **por cada pedido de Live con ese correo** (`pedidoLive`). El correo nunca se envía, porque su ruta no lo recibe.
- Las supresiones que ustedes envían a Live (`POST /api/integracion/tienda/supresion`) **no se reenvían de vuelta**.
- **Probado** contra nuestro simulador de su ruta (misma firma y respuestas): 202 con `SUP-1` y plazo; tienda caída, firma rechazada, 422 y «Reintentar».

## 6. Dominio propio (recordatorio de `LIVE-EN-PANEL-TIENDA-2` §2)
Estados: `sin_dominio | pendiente_dns | pendiente_https | activo | caducado | dominio_en_uso`, más el campo `alerta`. Solo un dominio `activo` se sirve y trae `url`. Live revisa los dominios cada 15 min; «Verificar ahora» (el `GET`) lo hace al instante.

## 7. Pendiente con ustedes
1. **Prueba conjunta en staging:** acceso sin contraseña (formulario → confirmación → editor), supresión (202), N2 con importación, zonas N1, resumen y dominio.
2. Confirmar si quieren el `Authorization: Bearer` en la supresión.
