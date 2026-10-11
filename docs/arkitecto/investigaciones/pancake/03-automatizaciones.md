# 03 — Automatizaciones de confirmación de pedidos (Pancake / Botcake / WhatsApp)

Fecha: 2026-10-11. Solo documentación pública; **sin credenciales ni llamadas autenticadas**.
Leyenda: **CONFIRMADO (URL)** = leído hoy en doc/spec oficial · **PROBABLE** = inferencia razonable, no verificada en cuenta real · **DESCONOCIDO** = no documentado / no encontrado.

Specs descargadas hoy (mismo directorio, para relectura):
- `botcake.yaml` ← https://developers.botcake.io/botcake.yaml (OpenAPI 3.1, base `https://botcake.io/api/public_api/v1`)
- `pancake-inbox.yaml` ← https://developer.pancake.biz/openapi/openapi.yaml
- `pancake-webhook.yaml` ← https://developer.pancake.biz/openapi/webhook.yaml
- `crm.yaml` ← https://crm.pancake.vn/developers/openapi/openapi.yaml
- `pos-openapi-en.json` ← Pancake POS Open API, https://docs.pancake.biz/pos/api/ (base `https://pos.pages.fm/api/v1`; descargado por la tarea 02)
- `meta-pricing.md`, `meta-categ.md`, `meta-send.md`, `meta-rates-USD.csv`/`meta-rates-COP.csv` (en realidad XLSX) ← developers.facebook.com

Base local leída primero: skill `jack-maple/pancake-botcake-knowledge` (+ `actualizacion-viva-2026-10-09.md`) y `maplestack-pancake-crm-multichat.md`. Lo de hoy coincide con ella; las novedades se marcan **[NUEVO]**.

---

## TL;DR

| Pregunta | Respuesta | Estado |
|---|---|---|
| ¿Botcake tiene API entrante para disparar un flujo desde un sistema externo? | Sí: `POST /pages/{page_id}/flows/send_flow` con `psid = "wa_" + teléfono`, `flow_id` y `payload` libre (variables `{{...}}` en la plantilla). Header `access-token` (token público de página, Settings → Integration → Public API) | CONFIRMADO (spec + guía OTP) |
| ¿Botcake permite enviar una plantilla WhatsApp directa sin flujo? | Sí: `POST /pages/{page_id}/flows/send_content` (`data.version:"v2"`, `type: whatsapp_message_template`, `template_id`, params) | CONFIRMADO |
| ¿Crear contacto / poner tags por API en Botcake? | No hay endpoint público para crear cliente ni para añadir tag. Sí para **actualizar custom fields** de un `psid` (`POST /customer/{psid}/customer_fields`) | CONFIRMADO (ausencia en spec de 42 rutas) |
| ¿Pancake Inbox puede escribir a un número nuevo de WhatsApp? | Sí: `POST /pages/{page_id}/conversations/{conversation_id}/messages` con `action: reply_inbox`, `template_id`, `template_params`; para número nuevo se arma `conversation_id = {pageID}_{teléfono}` | CONFIRMADO (spec Inbox, schema `WhatsappTemplateMessage`) |
| ¿Pancake Inbox: tags y asignar asesor por API? | Sí: `POST .../conversations/{id}/tags` (`action add/remove`, `tag_id`) y `POST .../conversations/{id}/assign` (`assignee_ids`); round-robin `POST /round_robin_users` | CONFIRMADO |
| ¿Pancake POS dispara mensajes por cambio de estado? | Sí, nativo: Configuración → Notificaciones → Pancake/Botcake: "cuando el pedido pase al estado X" → enviar mensaje o **correr secuencia Botcake** + poner/quitar tag Botcake | CONFIRMADO (doc POS, VI) para Messenger; WhatsApp vía secuencia Botcake + plantilla **CONFIRMADO para carritos Shopify**, para pedidos API **PROBABLE** |
| ¿POS emite webhooks de pedidos? | Sí: tipos `orders`, `customers`, `products`, `variations_warehouses`, `auto_call`; headers personalizables | CONFIRMADO (POS spec, `PUT /shops/{SHOP_ID}`) |
| ¿Respuesta Confirmar/Cancelar → actualizar pedido? | Botcake bloque **JSON API** (GET/POST/DELETE, **sin PUT**) llama a NUESTRO backend → backend hace `PUT /shops/{id}/orders/{id}` en POS (status 1 Confirmado / 6 Cancelado) | CONFIRMADO piezas; cadena completa PROBABLE |
| Costo plantilla Colombia | Utility **USD 0,0008** (COP 2,9455); Marketing **USD 0,0125** (COP 46,02); vigente 1-oct-2026 (lista, antes de descuentos por volumen). Utility dentro de ventana de 24 h abierta = gratis. Recargo de Pancake/Botcake: DESCONOCIDO | CONFIRMADO (rate card Meta) |
| Ventana 24 h | Se abre/renueva cuando el usuario escribe o llama; fuera de ella solo plantillas | CONFIRMADO (Meta) |

---

## 1) Entrada desde sistema externo: API / webhook entrante

### 1.1 Botcake — API pública (`https://botcake.io/api/public_api/v1`)
Autenticación: header `access-token: <token de página>` en todas las rutas (spec). El token se crea en *Setting / Integration / Public API* (guía OTP). La spec también tiene `POST /integration_page/list_access_token/{fb_id}` con `user-access-token` para listar tokens por página. — CONFIRMADO https://developers.botcake.io/botcake.yaml

| Operación útil | Ruta | Notas |
|---|---|---|
| Disparar flujo | `POST /pages/{page_id}/flows/send_flow` body `{psid, flow_id:int, payload:{}}` | Ejemplo oficial: `page_id = "waba_102952029333366"`, `psid = "wa_84963747415"`, `payload: {"code":"123456"}` y en la plantilla del flujo se usa `{{code}}`. — CONFIRMADO https://docs.pancake.biz/pancake/st-f8/st-p4/st-s8?lang=en |
| Enviar plantilla/contenido directo | `POST /pages/{page_id}/flows/send_content` body `{psid, data:{version:"v2", content:{messages:[{type:"whatsapp_message_template", template_id, category, language, components:[...]}]}}, message_tag?, payload?}` | También soporta mensajes interactivos (ej. listas) dentro de ventana. — CONFIRMADO https://docs.pancake.biz/botcake/st-f7/st-p2/st-s1?lang=en + spec |
| Listar/sincronizar plantillas | `GET /pages/{page_id}/message_templates?status=APPROVED`, `GET .../message_templates/sync` | Devuelve `id`, `name`, `category`, `components`, `status`. — CONFIRMADO spec |
| Custom fields de un cliente | `GET/POST /pages/{page_id}/customer/{psid}/customer_fields` body `{data:[{id, value}]}` | Sirve para guardar `order_code` en el contacto. Si el `psid` aún no existe en Botcake: DESCONOCIDO. — CONFIRMADO spec |
| Listar flujos / secuencias / tags | `GET /flows`, `GET /sequences/`, `GET /get_list_tag`, `GET /custom_fields` | Solo lectura: **no hay** `add tag`, `create customer`, `subscribe to sequence` públicos. — CONFIRMADO (ausencia) spec |
| MCP Botcake | `mcp.botcake.io` anuncia "gửi flow, tra cứu khách hàng, quản lý từ khóa/tag" | No reverificado; catálogo 49 tools del 24-sep. — PROBABLE |

Códigos de error: errores de negocio pueden venir HTTP 200 `{success:false}` (visto en agentes IA; aplicar igual a send_flow). — PROBABLE (base local + spec)
Límite de tasa Botcake: DESCONOCIDO (no está en spec).

¿`send_flow` a un número que **nunca escribió**? La guía OTP es exactamente ese caso de uso ("send custom OTP codes from your system to the customer's WhatsApp") y la guía Google Sheet trata leads fríos → **PROBABLE** que cree el suscriptor `wa_<tel>` al enviar plantilla. No hay frase explícita. Verificar en sandbox con un número propio.

**[NUEVO] Webhook entrante "Google Sheet Connect Webhooks"**: Botcake → Integrations → Google API genera una URL webhook; AppSheet la llama al crear/actualizar fila; el lead entra como suscriptor con *source* `GOOGLE_SHEET`; una **Regla** "New Subscriber" + condición Source = GOOGLE_SHEET → acción "Start a Flow". Teléfono con indicativo (ej. Colombia `573156912137`). — CONFIRMADO https://docs.pancake.biz/pancake/st-f8/st-p4/st-s7?lang=en. Llamar esa URL directamente desde nuestro backend (sin Sheets): payload no documentado → DESCONOCIDO; no recomendado (usar `send_flow`).

### 1.2 Pancake Inbox — API pública (`https://pages.fm/api/public_api/v1|v2`)
- Auth: `page_access_token` por **query string** (no header); no expira salvo regeneración. Límite **5 req/s por page_id**, 429 al exceder. — CONFIRMADO https://developer.pancake.biz/openapi/openapi.yaml
- Enviar plantilla WhatsApp: `POST /pages/{page_id}/conversations/{conversation_id}/messages` con `{action:"reply_inbox", template_id, template_params:{HEADER_PARAMS, BODY_PARAMS:{order_id:...}, BUTTONS_0_PARAMS:{...}}, sender_id?}`. **"In case of sending to a new phone number, you can manually create a conversation_id: [pageID]_[phoneNumber], ej. `waba_1234567890_821234567890`"**. HTTP 200 no garantiza envío: revisar `success`/`message_code`. — CONFIRMADO (schema `WhatsappTemplateMessage`)
- Tags conversación: `POST /pages/{page_id}/conversations/{conversation_id}/tags` `{action:add|remove, tag_id}`; asignar: `POST .../assign` `{assignee_ids:[...]}`; round robin: `POST /pages/{page_id}/round_robin_users`; notas: `POST /page_customers/{id}/notes`. — CONFIRMADO spec (escrituras ya probadas históricamente según skill local)
- Webhooks salientes Inbox: eventos `messaging`, `conversation` (tags/asignación/leído), `subscription`, `post`, `connect_status`. Requiere 1 *connection slot* extra por página. Suspensión automática si >80 % errores y ≥300 fallos en 30 min. Recomiendan responder 200 rápido, procesar en cola y **idempotencia** (pueden llegar duplicados). Firma/secret: no documentada → DESCONOCIDO (proteger por URL secreta + allowlist). — CONFIRMADO https://developer.pancake.biz/openapi/webhook.yaml
- Formato de la respuesta a botón quick-reply en el webhook `messaging` (¿texto del botón o payload?): DESCONOCIDO (ejemplo solo muestra `message`, `rich_message:null`).

### 1.3 Pancake POS — Open API (`https://pos.pages.fm/api/v1`, `api_key` por query)
- Crear pedido `POST /shops/{SHOP_ID}/orders` con `bill_full_name`, `bill_phone_number`, `shipping_address`, `items`, `cod`, `note`, `tags`, `custom_id` (ej. `"Ma0001"`), `order_sources`/`account`, `page_id`, `conversation_id`, `status`, `p_utm_*`. — CONFIRMADO spec
- Estados: 0 Nuevo, **17 Esperando confirmación**, 1 Confirmado, 6 Cancelado, 11 Reponiendo, 12/13 impresión, 8 Empacando, 9 Esperando recogida, 2 Enviado, 3 Recibido, 16 Cobrado, 4 Devolviendo, 15 Devolución parcial, 5 Devuelto, 7 Eliminado. — CONFIRMADO spec (enum `status`)
- Actualizar `PUT /shops/{SHOP_ID}/orders/{ORDER_ID}`; tags de pedido `GET/POST /orders/tags`. 429 con `error_code 106` al exceder tasa (valor del límite: DESCONOCIDO). — CONFIRMADO
- Webhook saliente POS: `PUT /shops/{SHOP_ID}` `{shop:{webhook_enable, webhook_url, webhook_types:["orders",...,"auto_call"], webhook_headers:{X-API-KEY:...}}}` (o en UI *Setting → Advance → Third-party connection → Webhook/API*). — CONFIRMADO
- **[NUEVO] Extras anti-devolución nativos**: `POST /orders/get_tracking_url` (“Get order confirm link”, campo `tracking_link` = "Link confirm order"); `POST /orders/{id}/trigger_call` = **Auto Voice** (llamada automática al teléfono del pedido; resultado por webhook `auto_call` con `answered` y `dtmf` = tecla pulsada; requiere add-on SIP Auto Voice); `order_call_laters` (recordatorios de llamada). — CONFIRMADO spec. Disponibilidad en Colombia/idioma de voz: DESCONOCIDO.
- `custom_id` único/consultable: no hay filtro `custom_id` en `GET /orders` (solo `search` por teléfono/nombre/nota) ni garantía de unicidad → DESCONOCIDO. La idempotencia debe vivir en nuestro lado.

### 1.4 Pancake CRM v2 (`crm.pancake.vn/api`, `api_key` query)
`POST /workspaces/{id}/orders` y `/{lead|contact|account}/records` (upsert) existen; históricamente `ORDER-CREATE` dio 422 `contact_id is required`. Sin triggers de mensajería documentados. Botcake custom fields pueden enlazarse a "CRM Field" si la página está conectada al CRM. — CONFIRMADO spec + https://docs.pancake.biz/botcake/st-f5/st-p6?lang=en. **No es la vía recomendada** para disparar confirmaciones.

---

## 2) Primer contacto con alguien que nunca escribió (Meta)

- Fuera de la ventana de servicio solo se pueden enviar **plantillas** aprobadas (marketing / utility / authentication). La ventana de 24 h se abre o renueva cuando el usuario escribe o llama. — CONFIRMADO https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages
- Mensajes no-plantilla: gratis (solo dentro de ventana). **Utility dentro de ventana abierta: gratis.** Click-to-WhatsApp/CTA de página abre ventana *Free Entry Point* de 72 h, todo gratis si se responde en 24 h. — CONFIRMADO https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
- **Tarifas Colombia por mensaje entregado (lista, vigentes 1-oct-2026)**: Marketing **USD 0,0125 / COP 46,0227**; Utility **USD 0,0008 / COP 2,9455**; Authentication USD 0,0008. Hay descuentos por volumen en utility/auth. — CONFIRMADO (rate cards USD/COP descargadas de la página de precios de Meta)
- Recargo de Botcake/Pancake por mensaje o plan requerido: DESCONOCIDO (no publicado en docs revisadas).
- Categoría: "Order Management – Confirm, update, or cancel an order… **should not promote, recommend, upsell, or cross-sell**". Mezclar confirmación + promo ⇒ marketing; Meta puede recategorizar y sancionar (restricción de utility 7/30 días). — CONFIRMADO https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization
  ⇒ El upsell **no** debe ir en la plantilla de confirmación; si se ofrece, hacerlo después de que el cliente responda (ventana abierta → mensajes libres gratis) o en plantilla marketing aparte.
- Opt-in: obligatorio antes de escribir; puede ser general (no exclusivo de WhatsApp) siempre que se cumpla la ley local, diga claramente que acepta recibir mensajes y **el nombre del negocio**. — CONFIRMADO https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in.md
  ⇒ Nuestro checkbox Ley 1581 debe nombrar la marca y mencionar WhatsApp para confirmación del pedido.
- Secuencias Botcake: si el cliente interactuó hace >24 h el contenido debe ser tipo POST-PURCHASE sin publicidad. — CONFIRMADO https://docs.pancake.biz/botcake/st-f3/st-p4/st-s6?lang=en

---

## 3) Flujo de confirmación (Confirmar / Cancelar)

Piezas confirmadas:
- Plantillas con botones `QUICK_REPLY` existen y Botcake las lista/sincroniza (ejemplo de spec con 2 quick replies). — CONFIRMADO spec
- Un flujo de Botcake puede contener una **plantilla** con variables `{{x}}` alimentadas por `payload` de `send_flow`. — CONFIRMADO guía OTP
- **Bloque JSON API** de Botcake: métodos **GET, POST, DELETE (no PUT/PATCH)**; headers (ej. `Authorization`), body JSON con variables `{{user.phone_number}}`, `{{user.id}}`, `{{user.<custom_field>}}`; guarda respuesta en custom fields por JSON Path; timeout ≈30 s; recomiendan rama de error. — CONFIRMADO https://docs.pancake.biz/botcake/st-f3/st-p3/st-s1?lang=en
- Secuencias Botcake se pueden **auto-suscribir al poner un tag** (Settings → Customer tags), con sync de tags en tiempo real Pancake→Botcake. — CONFIRMADO https://docs.pancake.biz/botcake/st-f3/st-p4/st-s6?lang=en
- POS → Notificaciones → Botcake: "Sử dụng khi" (al pasar a estado X) + filtro por fuente de pedido/transportadora + **Gắn/Gỡ thẻ Botcake** + "Kịch bản chăm sóc" (secuencia Botcake). — CONFIRMADO https://docs.pos.pages.fm/pos/tinh-nang-nang-cao/tin-nhan-tu-dong.md ; para WhatsApp con plantilla + secuencia: CONFIRMADO en carritos Shopify https://docs.pancake.biz/pos/st-f11/st-p4?lang=en (requiere POS + Botcake activos y elegir la cuenta WhatsApp en Notificación → Pancake).
- POS "Automated order" tiene formulario de confirmación, recordatorios y "crear pedido solo tras confirmar", pero **orientado a Messenger/comentarios FB**. — CONFIRMADO https://docs.pancake.biz/pos/st-f4/st-p2/st-s1?lang=en

No confirmado:
- Que el clic en un quick-reply de **plantilla** enrute a bloques distintos del flujo en Botcake: PROBABLE (comportamiento estándar de Flow Builder; no lo vi escrito).
- Que las variables de `payload` sigan disponibles en un bloque posterior (horas después): DESCONOCIDO → no depender; identificar por teléfono.
- Que Botcake actualice el **estado del pedido POS** de forma nativa al pulsar botón: DESCONOCIDO (Botcake ↔ POS documenta crear pedidos y sincronizar productos/custom fields, no cambiar estado). Por eso el cierre del ciclo pasa por nuestro backend.

Cadena recomendada (PROBABLE en conjunto, cada pieza CONFIRMADA):
```
Botón "Confirmar" → bloque JSON API (POST https://<live247>/api/integrations/botcake/confirmation
   headers: Authorization: Bearer <secreto-por-página>
   body: {"psid":"{{user.id}}","phone":"{{user.phone_number}}","order_code":"{{user.order_code}}","action":"confirm"})
 → nuestro backend: valida secreto, busca pedido pendiente por order_code (o último pendiente por teléfono),
   transición idempotente pending→confirmed, PUT POS /orders/{id} status=1 (o tag "CONFIRMADO_WA"),
   responde {"status":"success","msg":"..."} → Botcake guarda en custom field → bloque texto de agradecimiento.
Botón "Cancelar" → igual con action=cancel → POS status=6 + motivo; opcional asignar asesor (Inbox assign) para rescatar.
Sin respuesta → recordatorio (secuencia Botcake o reenvío desde nuestro scheduler a las X h, máx. 1–2) → luego tag "SIN_RESPUESTA" + asignar asesor / Auto Voice POS.
```

---

## 4) Diseño recomendado para Live 24-7

### 4.1 Elegir la vía (de más a menos recomendable)
| Opción | Cómo | Pros | Contras |
|---|---|---|---|
| **A. Live247 → Botcake `send_flow`** (recomendada) | Nuestro worker llama `send_flow` con `psid=wa_57<cel>` y `flow_id` del flujo "Confirmación COD" (plantilla utility + quick replies) | 1 llamada, sin depender de POS; todo el diálogo/recordatorios en Botcake; JSON API cierra el ciclo | Requiere Botcake con WABA conectada; límites de tasa no publicados |
| B. Live247 → POS (crear pedido status 17) → Notificación POS→Botcake secuencia | POS dispara al entrar en estado | Nativo, sin código de mensajería | Para WhatsApp/pedidos API no está documentado (solo carritos Shopify); depende de que el pedido viva en POS |
| C. Pancake Inbox directo | `messages` (`reply_inbox` + `template_id`, `conversation_id=pageID_tel`) + tags/assign por API | Control total desde nuestro backend | Respuesta de botones llega por webhook `messaging` con formato no documentado; la lógica de conversación queda en nuestro código |
| D. Meta Cloud API directo | Sin Pancake | Máximo control | Probablemente choca con el número ya conectado a Pancake/Botcake (PROBABLE: un número opera con un solo proveedor/app a la vez; no verificado hoy) → fuera de alcance |

Combinación sugerida: **A para el mensaje y la conversación; POS como sistema de pedidos** (crear pedido vía Open API con `custom_id = order_code`, actualizar estado desde el callback). Webhook POS `orders` opcional para reflejar cambios hechos por asesores.

### 4.2 Eventos que emitimos
| Evento interno | Acción externa |
|---|---|
| `order.created` (tras commit en Postgres, con `consent_1581 = true`) | (1) upsert pedido en POS (status 17) (2) `send_flow` confirmación |
| `order.upsell_accepted` | Actualizar ítems/total en POS (PUT). **No** reenviar plantilla; si la ventana está abierta, mensaje libre "pedido actualizado"; si no, plantilla utility "order_updated" sin promoción |
| `order.cancelled` (por cliente en web o por backoffice) | POS status 6; si el cliente no canceló por WhatsApp, plantilla utility "order_cancelled" opcional; detener recordatorios |
| `order.confirmed` (callback Botcake) | POS status 1 + tag; detener recordatorios |
| `order.no_response_timeout` | Tag Inbox `SIN_RESPUESTA` + assign/round-robin asesor; opcional `trigger_call` Auto Voice |

### 4.3 Outbox + reintentos + idempotencia
```sql
create table integration_outbox (
  id bigserial primary key,
  event_type text not null,                 -- order.created | order.upsell_accepted | order.cancelled ...
  order_code text not null,
  idempotency_key text not null unique,     -- ej. 'pancake:send_flow:confirm:' || order_code  (1 por pedido+acción)
  payload jsonb not null,                   -- ya minimizado
  status text not null default 'pending',   -- pending|processing|done|failed|dead
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  external_ref jsonb,                       -- pos_order_id, respuesta success, etc.
  created_at timestamptz default now(), updated_at timestamptz default now()
);
```
- Escribir el pedido **y** la fila outbox en la misma transacción (patrón transactional outbox). Worker (cron de Vercel/Supabase o pg_cron + Edge Function) toma lotes con `FOR UPDATE SKIP LOCKED`.
- Reintento exponencial con jitter (ej. 30 s, 2 m, 10 m, 30 m, 2 h; máx. 6) para 429/5xx/timeouts y `success:false` transitorio; **no** reintentar errores de validación (plantilla rechazada, número inválido) → `dead` + alerta.
- Ritmo ≤ 4 req/s por página (Inbox documenta 5/s; Botcake/POS sin cifra publicada).
- **Idempotencia**: Pancake/Botcake no aceptan clave de idempotencia (DESCONOCIDO/no existe en spec) ⇒ la garantía es nuestra: `unique(idempotency_key)`; antes de crear en POS, si `external_ref.pos_order_id` existe → PUT en vez de POST; si un POST dio timeout, buscar en POS con `search=<teléfono>` y `note`/`custom_id` antes de recrear. Para `send_flow` el riesgo es mensaje duplicado: marcar `done` solo con `success:true` y aceptar *at-least-once* en timeouts ambiguos (un duplicado de utility cuesta ~COP 3).
- Callbacks entrantes (JSON API Botcake, webhooks Pancake/POS): responder 200 rápido, encolar, transición de estado **condicional** (`update ... where status='pending_confirmation'`) para que doble clic o webhook duplicado no cambie nada.
- Secretos: tokens Botcake/Pancake/POS solo en variables de entorno del servidor; el callback de Botcake se autentica con un bearer propio rotado (JSON API permite header).

### 4.4 Datos mínimos (Ley 1581 — minimización)
| A Botcake `send_flow.payload` | A POS (pedido) | No enviar |
|---|---|---|
| `order_code`, primer nombre, total COD formateado, resumen corto de producto (≤60 car.), ciudad o fecha estimada (opcional), link de seguimiento si existe | Nombre, teléfono, dirección completa (necesaria para despacho), ítems, COD, `custom_id`, nota con `order_code`, fuente | Cédula/documento, email si no hace falta, IP, fecha de nacimiento, historial de compras, datos de pago, el texto completo de la autorización |

- Teléfono en E.164 sin `+` (`57XXXXXXXXXX`), `psid = "wa_57XXXXXXXXXX"`. Solo encolar si `consent_1581 = true` y guardar `consent_version` + timestamp en nuestra BD (no en Pancake).
- Registrar en logs solo `order_code` + estado; redactar teléfono (`57******1234`).
- Pancake/Botcake son encargados del tratamiento: debe constar en la política de datos y en el texto de autorización (transmisión internacional a proveedor, servidores fuera de Colombia → PROBABLE; ubicación exacta DESCONOCIDA).

### 4.5 Plantillas a crear (Meta, categoría UTILITY, idioma es_CO / es)
1. `confirmacion_pedido_cod` — "Hola {{1}}, recibimos tu pedido {{2}} por {{3}} pago contra entrega. ¿Lo confirmamos para despacho?" Botones QUICK_REPLY: **Confirmar** / **Cancelar** / (opcional) **Hablar con asesor**. Sin promociones.
2. `recordatorio_confirmacion` — mismo propósito, para 1 recordatorio.
3. `pedido_actualizado` / `pedido_cancelado` — informativas.
Botcake: botones ≤20 caracteres (límite observado histórico).

### 4.6 Pasos de puesta en marcha (para quien tenga credenciales)
1. Confirmar en la cuenta: WABA conectada a Botcake y a Pancake; plan Botcake con Public API; obtener `page_id` (`waba_...`) y token público (bóveda, no en código).
2. Crear y aprobar plantillas en WhatsApp Manager (Botcake → WhatsApp Manager → Template Management) y `GET /message_templates/sync`.
3. Construir flujo Botcake: plantilla con `{{order_code}}`… → ramas por botón → JSON API a nuestro callback → custom field `order_code` → texto final. Probar con Preview y un número propio.
4. Implementar outbox + worker + callback; probar en sandbox: pedido nuevo → mensaje → Confirmar → estado POS = 1; repetir clic → sin cambios; cortar red → reintento sin duplicar pedido POS.
5. Medir: % confirmados, % cancelados, % sin respuesta, tasa de devolución COD antes/después.

---

## 5) Huecos / pendientes de verificar en cuenta real
- `send_flow` a número sin conversación previa (PROBABLE); creación de suscriptor implícita.
- Enrutamiento de quick replies de plantilla en Botcake; persistencia de `payload` en bloques posteriores.
- Límites de tasa de Botcake y POS; recargos de Pancake/Botcake por mensaje.
- POS Notificación→Botcake para pedidos creados por API con fuente propia y canal WhatsApp (solo documentado para Shopify).
- Formato del quick reply en el webhook `messaging` de Pancake; firma de webhooks (no documentada).
- Unicidad/búsqueda por `custom_id` en POS.
- Auto Voice (`trigger_call`) en Colombia y en español.
