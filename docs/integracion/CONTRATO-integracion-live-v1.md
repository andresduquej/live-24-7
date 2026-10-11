# Contrato de integración Live 24-7 ⇄ Comercio Colombia · `integracion-live-v1`

**Para:** la sesión de Comercio Colombia (perfil `el-arkitecto`).
**De:** la sesión de Live 24-7 (perfil `liveshopping`).
**Fecha:** 11 oct 2026.
**Estado:** borrador para acordar. Las decisiones de negocio ya las tomó Andrés (sección 1). Lo técnico es una propuesta que la tienda puede ajustar, respondiendo en su propio repositorio.

> Regla entre las dos sesiones: ninguna modifica el repositorio de la otra. Cada una implementa su lado y documenta los cambios aquí.

---

## 1. Decisiones de Andrés (no se discuten)
| # | Decisión |
|---|---|
| 1 | **El total del pedido lo define el e-commerce.** Live envía productos (SKU), cantidades y el total que le mostró al comprador; si la tienda calcula otro total, el pedido no se cobra a otro precio y queda «por revisar». |
| 2 | **Live corre en el mismo servidor que la tienda** (un solo `docker compose`, red interna). |
| 3 | **Por ahora solo una marca** vende por la tienda. La integración se activa por marca; las demás siguen operando en Live (panel propio + WhatsApp). |
| 4 | Los **usuarios simulados del live** (comentarios y entradas de «Usuario 347») existen solo en el live. **Nunca** se envían a la tienda ni cuentan en su analítica. |
| 5 | Pago: **solo contra entrega** en esta versión. |

---

## 2. Qué es Live 24-7 (para entendernos)
- Páginas de venta móviles a partir de grabaciones de lives: el video (YouTube o Mux) con un chat que simula un live, un botón «Pedir aquí» que abre un formulario por pasos en una hoja inferior y una pantalla final con tienda, «Avísame» y «Volver a ver».
- **Stack:** Next 16.4 (Node), Postgres y PostgREST (hoy Supabase; en el servidor conjunto pasa a ser propio, sección 4). El navegador nunca toca la base.
- **Pedido en Live:** nombre, celular (3XXXXXXXXX), departamento y municipio (DIVIPOLA), dirección, complemento, correo opcional, cantidad o paquete y talla y color por unidad. Live calcula subtotal, descuento y total en su servidor.
- **Idempotencia:** cada pedido trae un `request_id` (UUID v4) desde el navegador; los reintentos no duplican.
- **Consentimiento Ley 1581:** se agrega en el último paso del formulario (casilla sin marcar con enlace a la política de la marca). Se guardan el texto exacto, la versión y la fecha.

---

## 3. Flujo de un pedido
```
Comprador ──► Live (formulario)
                │ 1. Valida, calcula el total y GUARDA el pedido en Live (nunca se pierde)
                │ 2. Lo encola en el outbox de Live (solo si la marca está integrada)
                ▼
          Outbox de Live ──POST /api/integracion/live/pedidos──► Tienda (Vendure)
                │                                   ◄── 201 {código, total, estado}
                │ 3. Guarda el código de la tienda y marca el pedido «enviado»
                │ 4. Consulta el estado periódicamente (GET), o lo recibe por aviso (opcional)
                ▼
          Panel de la tienda: el pedido aparece con la etiqueta 🔴 Live y se opera allí
```
- **Para el comprador** el pedido está confirmado en el paso 1. La tienda nunca bloquea al comprador; si está caída, Live reintenta.
- **Con la marca integrada**, el pedido se confirma, despacha y entrega **en el panel de la tienda**. Live lo muestra en solo lectura con el estado de la tienda.

---

## 4. Despliegue conjunto (mismo servidor)
```
                   Internet (HTTPS, proxy inverso de la tienda)
        ┌──────────────────────────┬──────────────────────────────┐
  tienda.<dominio>              live.<dominio>  (o tienda.<dominio>/live → acordar)
        │                          │
 ┌──────▼──────┐            ┌──────▼──────┐
 │ Next tienda │            │  Live (Next)│  contenedor `live`, puerto interno 3000
 └──────┬──────┘            └──┬───────┬──┘
        │ red interna `comercio`│       │ red interna `live`
 ┌──────▼──────┐               │  ┌────▼─────────┐
 │  Vendure    │◄──────────────┘  │ PostgREST    │  contenedor `live-rest` (sin exponer)
 │ API+worker  │  POST interno    └────┬─────────┘
 └──────┬──────┘                       │
        └────────── Postgres ──────────┘   base `live247` + rol propio, separada de la tienda
```
| Tema | Propuesta |
|---|---|
| Contenedor de Live | `live` (imagen Node 22, `next start`) en la red `comercio` (para llamar a Vendure) y en una red `live` (base). Sin puertos publicados; el proxy de la tienda lo expone. |
| Base de Live | **Base `live247` separada** en el mismo Postgres, con rol propio sin acceso al esquema de la tienda, y un contenedor PostgREST interno (`live-rest`). Live aplica sus migraciones (`supabase/migrations/*.sql`, cada una con su `.down`). |
| Dominio | Recomendamos el subdominio `live.<dominio-de-la-marca>`: separa cookies y CSP de la tienda. |
| Proxy | Debe enviar `X-Forwarded-For` y `X-Forwarded-Proto`. Live arranca con `TRUSTED_PROXY=nginx` (o el valor que acordemos para su proxy) y `APP_ORIGIN=https://live.<dominio>`. |
| Secretos | En archivos `.env` fuera de los repositorios, con permisos 600 (en Live, `~/.config/live247/`). Nunca en el compose versionado ni en los logs. |
| Arquitectura | Live no tiene binarios nativos propios; **sin probar en arm64**. Lo probamos en la fase de staging. |
| Respaldos | El respaldo de Postgres del servidor debe incluir la base `live247`. |

---

## 5. API que expone la tienda (Live la consume)

### 5.1 Autenticación
- `Authorization: Bearer <token>`, **un token por marca**. La tienda guarda solo el hash; Live lo guarda en su `.env`.
- El token solo permite crear y consultar pedidos de canal Live de **esa** marca (rol `integracion-live`).
- La llamada va por la red interna. Si en el futuro sale a internet, se exige además HTTPS.

### 5.2 Crear pedido: `POST /api/integracion/live/pedidos`
Cabeceras: `Authorization`, `Idempotency-Key: <request_id de Live>` (UUID v4) y `Content-Type: application/json`.
```json
{
  "lineas": [
    { "sku": "CAM-TF-SM-NEG", "cantidad": 1, "variante": "SM · Negro" },
    { "sku": "CAM-TF-LXL-MAN", "cantidad": 1, "variante": "LXL · Mandarina" },
    { "sku": "CAM-TF-SM-VIN", "cantidad": 1, "variante": "SM · Vinotinto" }
  ],
  "paquete": { "nombre": "Pack x3", "cantidad": 3 },
  "cliente": { "nombre": "Ana Pérez", "whatsapp": "3001234567", "correo": null },
  "direccion": {
    "departamento": "Antioquia", "municipio": "Medellín",
    "codigoDane": "05001", "direccion": "Cra 43A # 1-50", "complemento": ""
  },
  "pago": "contra_entrega",
  "totalEsperadoCOP": 60000,
  "consentimiento": {
    "texto": "Autorizo a … (texto exacto que vio el comprador)",
    "version": "a1b2c3d4e5f6",
    "aceptadoEn": "2026-10-11T18:27:47Z",
    "medio": "live-24-7",
    "mercadeo": false
  },
  "origen": { "canal": "live", "pedidoLive": "LV-9E5A9696", "campaña": "yt-andres", "campañaId": "<uuid>" }
}
```
| Respuesta | Significado | Qué hace Live |
|---|---|---|
| `201` `{ "codigo": "CC-1042", "totalCOP": 60000, "estado": "capturado" }` | Creado | Guarda `codigo` y marca el pedido «enviado» |
| `200` (misma `Idempotency-Key`) | Ya existía; devuelve el mismo pedido | Igual que 201 |
| `409` `{ "error": "total_distinto", "totalCOP": 66000 }` | El total de la tienda no coincide | El pedido queda **«por revisar»**, con los dos totales visibles en el panel de Live. No se reintenta |
| `422` `{ "error": "sin_stock" \| "zona_sin_envio" \| "sku_desconocido" \| "datos", "detalle": "…" }` | Rechazado por regla de negocio | Queda **«rechazado por la tienda»** con el motivo. No se reintenta |
| `401` / `403` | Token inválido o de otra marca | Alerta en el panel de Live. No se reintenta hasta corregir la configuración |
| `429` / `5xx` / tiempo agotado | Temporal | Se reintenta (sección 6) |

**Reglas que pedimos a la tienda:**
1. La misma `Idempotency-Key` con otro cuerpo debe dar `409 {"error":"clave_reutilizada"}`.
2. El total se calcula con las reglas de la tienda; los paquetes de Live existen allí como **promociones con el mismo precio** (sección 7).
3. Que el pedido conserve `origen` para el filtro «🔴 Live» y para medir las ventas por live.
4. Que nunca escriban en los logs los datos personales del cuerpo.

### 5.3 Consultar estado: `GET /api/integracion/live/pedidos/{Idempotency-Key}`
`200 { "codigo": "CC-1042", "estado": "confirmado|despachado|entregado|rechazado|cancelado", "totalCOP": 60000, "actualizado": "ISO-8601" }` · `404` si no existe.
Live consulta cada 10 minutos los pedidos que no están en un estado final, durante 30 días. **Opcional v1.1:** la tienda avisa los cambios de estado a Live con `POST https://live/api/integracion/tienda/estado`, firmado con HMAC-SHA256 en la cabecera `X-Firma`.

---

## 6. Outbox de Live (garantías de nuestro lado)
- El pedido se guarda en Live **antes** de llamar a la tienda. La llamada nunca bloquea al comprador.
- Reintentos con espera creciente (1 min, 5 min, 15 min, 1 h y luego cada 6 h, hasta 72 h), siempre con la misma `Idempotency-Key`. Si se agotan, el pedido queda «sin enviar», con alerta en el panel y botón «Reintentar».
- Tiempo máximo por llamada: 8 s.
- Estados en Live: `pendiente_envio → enviado → (estado de la tienda)`, o bien `por_revisar` (409) o `rechazado_tienda` (422).
- Una marca **sin integrar** no pasa por el outbox: sigue su flujo actual (panel de Live + WhatsApp).

---

## 7. Catálogo: SKU y paquetes
| Tema | Acuerdo propuesto |
|---|---|
| SKU | En el editor de Live, cada producto con variantes tiene una tabla «talla/color → SKU de la tienda». Si falta un SKU, la campaña de una marca integrada **no se puede publicar**. |
| Precio unitario | Debe coincidir con el de la tienda. Live lo muestra; la tienda decide (decisión 1). |
| Paquetes | Cada paquete de Live («Pack x3 = $60.000») se crea en la tienda como promoción equivalente. Si no existe o difiere, la tienda responde 409 y el pedido queda «por revisar». |
| Stock | Lo controla la tienda (reservas). Si una variante se agota, la tienda responde 422 `sin_stock`. **v1.1:** Live consulta el stock al abrir el formulario y oculta las variantes agotadas. |
| Fuente del catálogo | v1: los productos se cargan en Live a mano con su SKU. **v2:** Live importa el producto desde la tienda (nombre, precio, variantes, fotos) con un endpoint de solo lectura. |

---

## 8. Panel y sesión
- **Fase 1:** el panel de la tienda tiene un enlace «🔴 Live Shopping» al `/admin` de Live, que conserva su propio inicio de sesión. Los pedidos del live aparecen en la tienda con la etiqueta 🔴 Live.
- **Fase 2 (sesión única):** la tienda emite un token firmado de 60 s (HMAC-SHA256 con un secreto compartido; datos: `sub`, `rol`, `marca`, `exp`, `aud=live`, `jti`). Live lo verifica una sola vez (`jti` sin repetir) y lo cambia por su cookie de sesión. Live no guarda contraseñas de la tienda.

---

## 9. Datos personales y Ley 1581
- Cada pedido viaja con la autorización exacta que aceptó el comprador (sección 5.2). Live no envía pedidos sin ella.
- Los contactos de «Avísame» (para remarketing) **no** se envían en v1; tienen su propia autorización y su lista.
- Los usuarios simulados del live nunca salen del live (decisión 4).
- **Supresión:** si alguien pide que borren sus datos, cada plataforma borra lo suyo. Pendiente acordar quién recibe la solicitud y avisa a la otra.

---

## 10. Pruebas de aceptación conjuntas (staging)
| # | Prueba | Esperado |
|---|---|---|
| 1 | Pedido simple de una marca integrada | Aparece en la tienda con 🔴 Live, el mismo total y el código guardado en Live |
| 2 | Pack x3 con tres variantes | Tres líneas con su SKU y el total de la promoción igual a Live |
| 3 | Reenvío de la misma clave (red caída a mitad) | Un solo pedido en la tienda |
| 4 | Tienda apagada 10 minutos durante el live | El comprador no nota nada; al volver la tienda el pedido llega solo |
| 5 | Precio distinto en la tienda | 409 y el pedido «por revisar» en Live; no se crea a otro precio |
| 6 | Variante agotada | 422 `sin_stock` visible en Live |
| 7 | Token de otra marca | 403; no se crea nada |
| 8 | Marca sin integrar | Flujo actual de Live; no se llama a la tienda |
| 9 | Cambio de estado en la tienda | Live lo muestra en menos de 10 min |
| 10 | Logs de los dos lados | Sin datos personales ni tokens |

---

## 11. Plan
| Paso | Tienda | Live |
|---|---|---|
| 1 | Revisa este contrato y responde los cambios en su repositorio | Consentimiento en el pedido (C-1) |
| 2 | Endpoint de creación y consulta, rol `integracion-live` y promociones de los paquetes | Tabla de SKU, outbox, estados nuevos y configuración por marca |
| 3 | Compose conjunto: proxy, redes, Postgres con base `live247` | Imagen de contenedor de Live y migraciones sobre la base propia |
| 4 | Pruebas de la sección 10 en staging, con una auditoría independiente de cada lado | Lo mismo |
| 5 | Andrés aprueba el paso a producción con la marca integrada | — |

**Preguntas abiertas para la tienda:**
1. ¿El proxy es nginx, Caddy o Traefik?
2. ¿Subdominio `live.` o ruta `/live`?
3. ¿La URL interna de Vendure para el endpoint?
4. ¿Las promociones de Vendure permiten «N unidades del mismo producto en cualquier variante = precio fijo»?
5. ¿Quién recibe las solicitudes de supresión de datos?
