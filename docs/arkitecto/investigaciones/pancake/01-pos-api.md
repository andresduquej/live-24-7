# 01 — Pancake POS (Poscake) Open API: crear pedidos desde Live 24-7 y disparar confirmaciones

Fecha: 2026-10-11. Investigación solo documental: no se usaron credenciales ni se hicieron llamadas autenticadas a Pancake.
Leyenda: **CONFIRMADO** (con URL oficial) · **PROBABLE** (deducción razonable a partir de documentación oficial) · **DESCONOCIDO** (no documentado; hay que probarlo en sandbox).

Fuentes principales:
- Referencia Open API (Scalar): https://docs.pancake.biz/pos/api/ → spec real `https://docs.pancake.biz/pos/api/openapi.json?lang=en` (OpenAPI 3.1.0, v1.0.0, 86 rutas, 1,33 MB). Copia local: `pos-openapi-en.json` (esta carpeta). Lista de rutas: `paths.txt`. Esquema resuelto de POST /orders: `post_orders.json`.
- Guías: https://docs.pancake.biz/pos/st-f13/st-p1?lang=en (overview), …/st-p2 (API key), …/st-p3 (estados).
- Textos de páginas de la doc descargados con navegador: `docs1.json` … `docs5.json`.

Conocimiento local previo (jack-maple `pancake-botcake-knowledge`): marcaba POS como "sin verificar contra spec oficial". **Este informe cierra ese hueco para POS.** Coincide en: base `pos.pages.fm/api/v1` + `api_key` por query. Sin contradicciones relevantes. Advertencia que se mantiene: HTTP 200 ≠ persistencia; releer siempre.

---

## 1. Crear pedido

### 1.1 Endpoint y autenticación — CONFIRMADO
- `POST https://pos.pages.fm/api/v1/shops/{SHOP_ID}/orders?api_key=...` — "Create order". Fuente: spec (`paths./shops/{SHOP_ID}/orders.post`), https://docs.pancake.biz/pos/api/
- Servidor único: `https://pos.pages.fm/api/v1`. Fuente: https://docs.pancake.biz/pos/st-f13/st-p1?lang=en
- Auth: `api_key` en **query string** (securityScheme `ApiKeyAuth`, `in: query`). Se crea en **Configuración → Avanzado → Integraciones de terceros → Webhook - API → pestaña API Key → Agregar**. La clave de tienda tiene **acceso admin total, no se puede limitar**, una por tienda. Fuente: https://docs.pancake.biz/pos/st-f13/st-p2?lang=en
- Existe también "account API key" (personal, con los permisos del usuario en cada tienda), documentada para el MCP. Fuente: https://docs.pancake.biz/pos/st-f14/st-p2?lang=en. Si sirve igual contra la Open API: **PROBABLE**, no documentado explícitamente para REST. Recomendación: para un backend usar clave de tienda guardada solo en servidor (nunca en el cliente Next.js) o, mejor, una account key de un usuario con permisos mínimos si se confirma que funciona.
- `SHOP_ID`: `GET /shops?api_key=...` devuelve `{success:true, shops:[{id,...}]}`. Fuente: st-p2 (arriba).

### 1.2 Campos obligatorios — CONFIRMADO (según spec)
- Body JSON; `required: ["shop_id"]` en el objeto pedido; en cada ítem `required: ["quantity","variation_id"]`. Fuente: spec, `post /shops/{SHOP_ID}/orders` → requestBody.
- `items[].variation_id`: "Variation ID (**SKU of the variation can also be used**)". → **Los productos y variantes deben existir antes en POS.** No hay ítems libres por texto documentados. Fuente: spec (mismo endpoint).
- `items[].variation_info`: opcional; "se recomienda enviar `retail_price` para que el precio de la línea sea correcto". Fuente: spec.
- En el ejemplo oficial se envían además `warehouse_id`, `shipping_address`, `bill_full_name`, `bill_phone_number`, `status: 0`. Que `warehouse_id` sea imprescindible en la práctica: **PROBABLE** (la guía de automatización dice que sin bodega los pedidos automáticos fallan: https://docs.pancake.biz/pos/st-f12/st-p1?lang=en).
- La respuesta 200 devuelve el objeto pedido (`id`, `system_id`, `display_id`, `status`, …). Errores 4xx de este endpoint: **no documentados** (solo se documenta 200) → DESCONOCIDO.

### 1.3 Mapeo Live 24-7 → POS

| Dato Live 24-7 | Campo POS | Estado |
|---|---|---|
| Nombre | `bill_full_name` y `shipping_address.full_name` | CONFIRMADO (campos existen) |
| Teléfono | `bill_phone_number` y `shipping_address.phone_number` | CONFIRMADO campos; **formato (+57 / 10 dígitos) DESCONOCIDO** — POS deduplica clientes por teléfono (ver §2) y Botcake/WhatsApp necesitan indicativo; probar ambos en sandbox |
| Correo | `bill_email` | CONFIRMADO |
| Departamento | `shipping_address.province_id` (+`province_name`) | Campo CONFIRMADO; IDs de Colombia: ver §1.4 |
| Municipio | `shipping_address.district_id` (+`district_name`) | Campo CONFIRMADO; equivalencia dpto→province / municipio→district: PROBABLE |
| Dirección + complemento | `shipping_address.address` (texto) y/o `full_address` | CONFIRMADO. Si se envía `address` sin `province_id`, POS intenta parsear el texto y rellenar province/district/commune; **se omite si no logra resolver una "commune"** |
| País | `shipping_address.country_code` | Campo CONFIRMADO; valor para Colombia (¿"57"? ¿"CO"?) DESCONOCIDO. `/geo/provinces` usa código telefónico (Vietnam = 84) |
| Producto + talla/color por unidad | `items[]` con un `variation_id` por combinación talla/color, `quantity` | CONFIRMADO (requiere variantes creadas en POS). Unidades con tallas distintas → líneas distintas |
| Cantidad / pack | `items[].quantity`; pack como producto/variante propia o **combo** (`/combo_products`, `activated_combo_products`) | Campos CONFIRMADOS; mejor modelado: decisión de negocio |
| Descuento | `items[].discount_each_product` (+`is_discount_percent`) y/o `total_discount` | CONFIRMADO campos. Ojo: si la tienda instala la app "Discount confirmation", un descuento sobre umbral deja el pedido en **17 – Esperando confirmación** (https://docs.pancake.biz/pos/st-f4/st-p2/st-s5?lang=en) |
| Upsell | ítem adicional; flag `variation_info.is_upsale_product`; regalo: `is_bonus_product` | CONFIRMADO campos; semántica exacta de `is_upsale_product` en creación: DESCONOCIDO |
| Total COP | `cod` ("Cash on delivery") = monto a recaudar; `shipping_fee`, `is_free_shipping`; POS recalcula `total_price`/`money_to_collect` | Campos CONFIRMADOS; si POS respeta el `cod` enviado o lo recalcula: DESCONOCIDO → releer y comparar |
| Moneda | Moneda por defecto de la tienda (Configuración → Información de tienda → País de negocio + moneda); campo `order_currency` | CONFIRMADO (https://docs.pancake.biz/pos/st-f12/st-p2?lang=en) |
| Código LV-XXXX | `custom_id` ("Custom ID") | CONFIRMADO campo; unicidad/indexación DESCONOCIDA |
| Autorización de datos | `note` (nota interna) con fecha/hora y versión de política | CONFIRMADO campo (no hay campo específico de consentimiento) |
| Notas | `note` (interna), `note_print` (impresa en guía) | CONFIRMADO |
| Fuente/origen | `account` (Order source ID) + `account_name`, `order_sources`; IDs desde `GET /shops/{SHOP_ID}/order_source` | CONFIRMADO lectura. **Crear una fuente "Live 24-7" por API: no existe endpoint** → crearla en UI (PROBABLE que la UI lo permita; el ejemplo muestra fuentes tipo landing con `parent_id: -7`) |
| Marca live | `is_live_shopping`, `is_livestream` (booleanos) | CONFIRMADO |
| Etiquetas | `tags: [{id, name}]`; listar `GET /orders/tags`, crear `POST /orders/tags` (`name` obligatorio) | CONFIRMADO. La memoria local advierte que tags vía API interna `.vn` no persistían con payload parcial → **releer tras crear** |
| UTM | `p_utm_source`, `p_utm_medium`, `p_utm_campaign`, `p_utm_term`, `p_utm_content`, `link` | CONFIRMADO |
| Estado inicial | `status: 0` (Nuevo) | CONFIRMADO |
| Bodega | `warehouse_id` (de `GET /shops/{SHOP_ID}/warehouses`) | CONFIRMADO |

Ejemplo de body **derivado de la spec (NO probado)**:
```json
{
  "shop_id": 123,
  "status": 0,
  "custom_id": "LV-0042",
  "warehouse_id": "<uuid bodega>",
  "account": "<id fuente Live 24-7>",
  "is_live_shopping": true,
  "bill_full_name": "Ana Pérez",
  "bill_phone_number": "3001234567",
  "bill_email": "ana@example.com",
  "shipping_address": {
    "full_name": "Ana Pérez", "phone_number": "3001234567",
    "address": "Cra 10 # 20-30, Apto 401",
    "province_id": "<id dpto>", "district_id": "<id municipio>"
  },
  "items": [
    {"variation_id": "SKU-CAMISA-M-NEGRO", "quantity": 1, "discount_each_product": 0,
     "variation_info": {"retail_price": 89900}},
    {"variation_id": "SKU-CAMISA-L-BLANCO", "quantity": 1, "discount_each_product": 10000,
     "variation_info": {"retail_price": 89900}}
  ],
  "shipping_fee": 0, "is_free_shipping": true,
  "total_discount": 0,
  "cod": 169800,
  "tags": [{"id": 7, "name": "LIVE"}],
  "note": "Live 24-7 LV-0042 | habeas data aceptado 2026-10-11T15:02-05:00 v1"
}
```

### 1.4 Colombia y direcciones
- POS soporta tiendas con **País de negocio = Colombia**: integraciones HOKO, Dropi y Effi exigen ese ajuste y bodega con dirección colombiana. **CONFIRMADO**: https://docs.pancake.biz/pos/st-f2/st-p4/st-s1?lang=en, https://docs.pancake.biz/pos/st-f2/st-p4/st-s1/st-ss9?lang=en (Dropi), https://docs.pancake.biz/pos/st-f2/st-p4/st-s1/st-ss12?lang=en (Effi).
- Catálogo geográfico: `GET /geo/provinces?country_code=…` (obligatorio; ejemplo Vietnam = 84), `GET /geo/districts?province_id=…`, `GET /geo/communes?province_id=…&district_id=…`. **CONFIRMADO** (spec).
- Que `country_code=57` devuelva departamentos de Colombia y districts = municipios: **PROBABLE** (Pancake opera en Colombia, pero la spec solo documenta VN). Qué hay en el nivel "commune" para Colombia: **DESCONOCIDO**. Primera prueba de sandbox: `GET /geo/provinces?country_code=57` y cachear la tabla DANE↔ID Pancake en Live 24-7.
- Transportadoras colombianas en POS: la doc lista conectores VN/PH (GHN, GHTK, J&T, SPX, Lalamove, Flash). Para Colombia la vía documentada es **Effi** (POS→Effi, fulfillment) o Dropi/HOKO (entrada de pedidos). Despacho directo a Servientrega/Coordinadora/Inter desde POS: **DESCONOCIDO** (no aparece en la doc).

---

## 2. Idempotencia, duplicados, límites y estados

- **Idempotencia: no hay `Idempotency-Key` ni nada equivalente en la spec** (búsqueda "idempot": 0 coincidencias). **CONFIRMADO por ausencia** en https://docs.pancake.biz/pos/api/openapi.json
- Mitigación: guardar `custom_id = LV-XXXX`, persistir en Live 24-7 el `id` POS devuelto **antes** de marcar como enviado y, ante timeout, buscar antes de reintentar con `GET /shops/{SHOP_ID}/orders?search=<teléfono>&startDateTime=…` (`search`: "Phone number, name of customer, note, …"). Que `search` encuentre por `custom_id`: DESCONOCIDO → por eso repetir el LV-XXXX en `note` (sí indexada según la descripción). PROBABLE.
- Campos relacionados con duplicados (CONFIRMADO que existen, comportamiento no documentado): `merge_order` ("Allows merging orders"), `duplicated_phone`, `duplicated_customer`, `reports_by_phone` (pedidos fallidos/exitosos del teléfono — útil para riesgo COD). Fuente: spec.
- La doc de pedidos automáticos dice que el teléfono es "la clave para prevenir pedidos duplicados" en ese flujo (chat/live de Facebook), no en la API. https://docs.pancake.biz/pos/st-f4/st-p2/st-s1?lang=en
- **Límite de tasa**: la spec documenta HTTP **429** `{"success":false,"message":"You have reached the limit of requests","error_code":106}` ("The Open API request rate limit was reached"), solo declarado en `GET /orders/{ORDER_ID}/messages`. **Cifra oficial: DESCONOCIDA.** (Un MCP de terceros usa 1000/min y 10000/h como token bucket propio — no es fuente oficial: https://github.com/tranquan2206/pancake-pos-mcp). Recomendación: cola con reintento exponencial ante 429/5xx.
- **Estados** — CONFIRMADO, https://docs.pancake.biz/pos/st-f13/st-p3?lang=en: 0 Nuevo · 17 Esperando confirmación · 1 Confirmado · 11 Esperando stock · 20 Pedido a proveedor · 12 Esperando impresión · 13 Impreso · 8 Empacando · 9 Esperando recogida (descuenta stock) · 2 Enviado (bloquea edición de ítems/descuentos; crea cuenta por cobrar si COD) · 3 Recibido · 16 Dinero cobrado (ingreso) · 4 Devolviendo · 15 Devolución parcial · 5 Devuelto · 6 Cancelado · 7 Eliminado (recuperable 30 días). Filtro: `filter_status[]`. Transiciones típicas: 0→{17,1,11,20,12,13,8,9,6,7}; 9→{2,1,6}; 2→{3,4}; 3→{16,4}.
- Actualizar pedido (p. ej. pasar a 1 cuando el cliente confirma o a 6 si cancela): `PUT /shops/{SHOP_ID}/orders/{ORDER_ID}`. CONFIRMADO (spec). Cancelación por API = status 6; no hay borrado duro por MCP (https://docs.pancake.biz/pos/st-f14/st-p4?lang=en).

---

## 3. Webhooks POS → Live 24-7 — CONFIRMADO
- Configuración en UI **Configuración → Avanzado → Integraciones de terceros → Webhook/API** o por API `PUT /shops/{SHOP_ID}` con body `{"shop":{"webhook_enable":true,"webhook_url":"https://…","webhook_email":"…","webhook_types":["orders"],"webhook_headers":{"X-API-KEY":"…"}}}`. Fuente: spec, operación "Webhook configuration".
- Tipos: `orders`, `customers`, `products`, `variations_warehouses`, `auto_call`. El sistema hace **POST** a la URL; payload de `orders` = esquema `WebhookOrderResponse` (el objeto pedido completo, con `status`, `status_history`, `partner.extend_update`, etc.).
- Autenticación del webhook: solo **cabeceras personalizadas** (`webhook_headers`) → poner un secreto y validarlo. **Firma HMAC, reintentos, orden de entrega y qué eventos disparan el POST: DESCONOCIDOS** (no documentados). `webhook_email` recibe avisos de error.
- Recomendación: endpoint idempotente (clave `id`+`updated_at`/`status`), responder 200 rápido y, si hace falta, releer con `GET /orders/{ORDER_ID}`.
- Ojo: `PUT /shops/{SHOP_ID}` sobrescribe la configuración de webhook de la tienda; si ya hay otra integración (Effi/Dropi, etc.) usando webhook, podría pisarse. PROBABLE; leer antes de escribir.

---

## 4. Automatizaciones de confirmación cuando entra un pedido por API

### 4.1 Lo que POS ofrece de forma nativa — CONFIRMADO
Fuente: https://docs.pancake.biz/pos/st-f11/st-p1?lang=en ("Automated message")
- Canales nativos de POS: **Pancake (Messenger, vía página de Facebook conectada, sin coste por mensaje)** y **SMS (eSMS, de pago)**; también Zalo. **WhatsApp no aparece como canal nativo de mensajes automáticos de POS** en esa página.
- Tipo "**Order update messages**": se disparan cuando cambia **estado o etiqueta** del pedido; filtros: estado ("Use when"), **fuente del pedido**, transportadora; se pueden programar. Contenido con variables (código, nombre, COD…).
- "**Create an automated message with Botcake**": en lugar de texto de POS, POS ejecuta un **escenario/secuencia de Botcake** (eligiendo página, tag a añadir/quitar, escenario). POS solo pone la condición; el contenido lo pone Botcake.
- Restricciones documentadas: Messenger solo dentro de **24 h** desde la última interacción (lo de fuera de ventana "debe manejarlo Botcake"); si el cliente **nunca interactuó con la página** no hay canal Pancake; el filtro de transportadora es la causa nº1 de "no envía"; un escenario Botcake sin paso de envío no manda nada.

### 4.2 WhatsApp — PROBABLE (documentado para Shopify, no para API)
Fuente: https://docs.pancake.biz/pos/st-f11/st-p4?lang=en ("Shopify carts & draft orders") — es la única guía que describe confirmación por WhatsApp desde POS:
- Requiere Pancake con **POS y Botcake activados**.
- Ruta UI: **Pedido automático → "Enviar automáticamente mensajes de confirmación de pedido" → Configurar recordatorios**; plataforma de envío **Botcake**; se adjunta una **secuencia de Botcake** que contiene una **plantilla de WhatsApp aprobada por Meta** (máx. 5 variables, rellenadas en body params); además en **Configuración → Notificación → Pancake** se elige la **cuenta de WhatsApp Business** que dispara.
- La pantalla filtra por **"Order source"** (allí: Shopify). Que funcione igual con fuente "Live 24-7" / pedidos creados por Open API: **PROBABLE, no documentado** → probar en sandbox.
- Requisitos WhatsApp en Botcake (CONFIRMADO, https://docs.pancake.biz/botcake/st-f2/st-p5?lang=en): plan **Pro**; WABA verificada; número conectado ("Connected") y verificado; display name aprobado; límite ≠ 50 clientes/24 h. Fuera de la ventana de 24 h solo plantillas aprobadas (https://botcake.io/es/integrations/whatsapp).
- **Clave no documentada (DESCONOCIDO):** cómo resuelve POS/Botcake el contacto de WhatsApp de un pedido creado por API cuyo cliente nunca escribió al número (¿por `bill_phone_number` → `wa_<telefono>`?). Es el punto crítico a probar.

### 4.3 Alternativa más controlable — PROBABLE
Live 24-7 dispara la confirmación directamente con la **API pública de Botcake** (`send_flow` con `psid = "wa_" + número`, `flow_id` entero — verificado en la spec pública de Botcake según `actualizacion-viva-2026-10-09.md` §2.2 local) y, cuando el cliente responde Confirmar/Cancelar, el flujo/agente actualiza el pedido (o Live 24-7 hace `PUT /orders/{id}` status 1/6). Ventajas: no depende del filtro por fuente de POS; idempotencia controlada por Live 24-7. Requisito: plantilla WhatsApp aprobada dentro del flujo para contactos sin conversación previa (PROBABLE; validar).

### 4.4 Llamadas
- `POST /shops/{SHOP_ID}/orders/{ORDER_ID}/trigger_call` y webhook tipo `auto_call` existen (auto-llamada de confirmación). CONFIRMADO existencia (spec); cobertura en Colombia/proveedor: DESCONOCIDO.

---

## 5. Alternativas si no se usa la Open API
| Vía | Qué hace | Estado / fuente |
|---|---|---|
| **Webcake Landing / Storefront** conectado a POS | Pedidos del formulario entran a POS; inventario POS→Webcake. Live 24-7 tendría que delegar el checkout a Webcake (o embeberlo) | CONFIRMADO https://docs.pancake.biz/pos/st-f2/st-p4/st-s2?lang=en. Webcake también envía info de pedido por WhatsApp Business vía plantilla/Botcake: https://docs.pancake.biz/webcake/st-f3/st-p3/st-s3?lang=es , https://docs.pancake.biz/storecake/st-f3/st-p5/st-s2/st-ss2?lang=en |
| **Shopify / WooCommerce** conectado a POS | Pedidos fluyen a POS y es el único caso con confirmación WhatsApp documentada paso a paso | CONFIRMADO (mismas URLs §4.2 y st-s2). Exige montar tienda intermedia: no recomendado solo para esto |
| **Pedidos automáticos desde chat/comentarios/live de Facebook** | POS crea pedidos por palabra clave + teléfono y manda formulario de confirmación por Messenger | CONFIRMADO https://docs.pancake.biz/pos/st-f4/st-p2/st-s1?lang=en. Solo canales conectados (FB/IG/TikTok chat), no plataformas propias |
| **Botcake "pedido automático a POS"** | Flujo Botcake recoge nombre/dirección/teléfono en campos sincronizados y crea pedido en POS | CONFIRMADO https://docs.pancake.biz/botcake/st-f6/st-p2?lang=en |
| **Dropi / HOKO / Effi** (Colombia) | Entradas/salidas de pedidos con país = Colombia | CONFIRMADO §1.4 |
| **MCP oficial POS** `https://mcp-pos.pancake.biz/mcp` (header `X-Api-Key`) | Para asistentes IA, no para backend productivo | CONFIRMADO https://docs.pancake.biz/pos/st-f14/st-p2?lang=en |
| **Importación Excel / Google Sheets / Lark** | Sync POS→Sheets/Lark documentado (sentido salida). Importar pedidos masivo por Excel: DESCONOCIDO en esta revisión | https://docs.pancake.biz/pos/st-f9/st-p4?lang=en (no leído a fondo) |
| **Zapier / Make** | No se encontró app oficial de Pancake POS. Se puede usar módulo HTTP genérico contra la Open API | DESCONOCIDO (sin evidencia oficial) |

---

## 6. Veredicto y plan mínimo de prueba (sandbox, con autorización)
**Viable**: Live 24-7 puede crear pedidos en POS por Open API (`POST /shops/{SHOP_ID}/orders`), recibir cambios de estado por webhook y actualizar estado por `PUT`. Lo que no está garantizado por documentación: geografía colombiana exacta, idempotencia, límite numérico de tasa, y sobre todo que la **confirmación WhatsApp de POS/Botcake se dispare para pedidos con fuente API**.

Pruebas en orden (tienda de prueba, clave de tienda solo en servidor):
1. `GET /shops`, `GET /shops/{id}/warehouses`, `GET /order_source`, `GET /orders/tags`.
2. `GET /geo/provinces?country_code=57` → `districts` → `communes`; construir tabla DANE↔Pancake.
3. Crear 2 productos con variantes talla/color (o usar existentes por SKU).
4. `POST /orders` mínimo (shop_id, warehouse_id, bill_*, shipping_address, items, cod, custom_id, note) → releer `GET /orders/{id}` y comparar total/cod/descuentos/dirección/tags.
5. Reintento simulado con mismo `custom_id` → ver si duplica (esperado: sí) y si `search` lo encuentra.
6. Configurar webhook `orders` hacia un endpoint de prueba; cambiar estado en UI; registrar payload, reintentos y cabeceras.
7. Configurar mensaje automático de "Order update" / recordatorio de confirmación con Botcake + plantilla WhatsApp, filtrado por fuente "Live 24-7"; crear pedido de prueba con teléfono propio sin conversación previa → ¿llega?
8. Si 7 falla: probar §4.3 (Botcake `send_flow` desde Live 24-7).
