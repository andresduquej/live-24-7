# Auditoría A-012 — Checkout contra entrega, upsell, conversiones, recargos, zonas (Live 24-7)

- Alcance: `main@d2cdddc` (copia `git archive` en `scratch/audit-a012/repo`). **El árbol de trabajo tiene cambios sin commit** (OrderForm, LivePlayer, experience, CampaignEditor: vitrina/flash P-28) que NO se auditan; las líneas citadas son de d2cdddc.
- Base propia: `live247a12` (55502/55503). `npm test` → **102/102 pass** (evidencia abajo).
- Sondas: `scratch/audit-a012/repo/probes/a012.test.ts` (store contra mi base) y `probes/sonda_http.py` contra servidor propio `next dev` en 127.0.0.1:3912 apuntando a mi base (sin TIENDA_URL, sin tokens de conversiones → sin red externa). Servidor detenido y base bajada al final.

## Resumen
| ID | Sev. | Tema |
|---|---|---|
| A12-01 | **ALTO** | Política de la tienda > 700 caracteres o con saltos de línea → la base rechaza TODOS los pedidos (503) |
| A12-02 | MEDIO | Upsell aceptado después de rechazarlo / después de enviar la conversión |
| A12-03 | MEDIO | Reintento con la misma requestId y otros datos → gracias/WhatsApp con un pedido distinto al guardado |
| A12-04 | MEDIO (decide Andrés) | El texto de autorización no cubre el envío a Meta/TikTok/Google |
| A12-05 | BAJO | No se verifica que el texto de autorización guardado sea el que se mostró (marcas no integradas) |
| A12-06 | BAJO | Conversión diferida solo en memoria (se pierde si se reinicia) |
| A12-07 | BAJO | Clave HMAC por defecto si falta IP_HASH_SALT en LOCAL_TEST_MODE |
| A12-08 | MEDIO | Contraste del texto legal < 4,5:1 en 4 de 5 plantillas |
| A12-09 | BAJO | UX/accesibilidad móvil (zoom bloqueado, parpadeo de la cuenta regresiva, errores sin aria, foco del modal) |

Nada crítico. El cálculo del precio en el servidor, la regla CHECK, el upsell atómico, el HMAC, la conversión única, las zonas y el down de la migración 8 se comportan bien (ver «Verificado sin hallazgos»).

## Hallazgos

### A12-01 · ALTO · La política de la tienda puede tumbar TODOS los pedidos de la marca integrada (texto > 700 o con saltos de línea)
- `src/server/tienda.ts:160` acepta `texto` de la tienda hasta **2000** caracteres y solo hace `trim()` (conserva `\n`).
- `src/app/api/solicitudes/route.ts:71-76` guarda ese texto tal cual en `consent_text`.
- `supabase/migrations/20261011000006_order_consent.sql:9` exige `length(consent_text) between 10 and 700 and consent_text !~ '[[:cntrl:]]'`.
- Sonda (store real contra mi base):
  ```
  P1 consent 701 chars -> ERROR: crear pedido: HTTP 400
  P2 consent con \n -> ERROR: crear pedido: HTTP 400
  ```
  En la ruta, el error cae al `catch` → 503 «No pudimos registrar el pedido» para cada comprador mientras la tienda publique esa política (el contrato no limita longitud ni prohíbe saltos; el simulador usa textos cortos de una línea, por eso las pruebas pasan).
- Ruta completa (mismo mecanismo, vía texto de campaña): con `form.consent = repeat('{marca} ', 75)` (600 caracteres, válido para el editor) y marca «Tienda Bebés (demo)», TODO pedido válido de mi servidor responde
  ```
  A1 consentimiento de campaña expandido >700: (503, {'message': 'No pudimos registrar el pedido. Intenta de nuevo.'})
  H1/H5/H6/R1/U0 (pedidos válidos) → 503 ; los inválidos siguen dando 409/422
  ```
- Corrección: en `getPolicy` normalizar igual que la base (reemplazar control/formato invisible por espacio, colapsar espacios) y **rechazar** (no cortar: cortar cambia el texto aceptado) textos > 700 → tratar como «sin política» con alerta visible en el panel; o subir el límite de la base a 2000 en una migración nueva. Añadir prueba con política multilínea y de 701 caracteres. Mismo riesgo menor para la campaña: `consent` (600) con varios `{marca}` puede superar 700 tras `replaceAll` (`route.ts:71`); validar en el editor la longitud ya expandida.

### A12-02 · MEDIO · Se puede agregar el upsell DESPUÉS de rechazarlo y de enviar la conversión (valor de conversión incorrecto)
- `upsell/route.ts:32-46`: el rechazo (`accept:false`) llama `dispatchPurchase` (reclama `capi_sent_at` y envía el total sin upsell) y `releaseOutbox`, pero el permiso sigue válido 15 min y no queda constancia de la decisión.
- `order_add_upsell` (versión vigente en `20261011000011_a010_fixes.sql:26-38`) no comprueba `capi_sent_at` ni una «decisión tomada»; solo ventana, estado y que la cola no esté congelada/bloqueada.
- Sonda: `P3 claim -> 99900 | addUpsell tras claim -> 112800 | total final 112800`.
- Efecto: con el mismo token, «No, gracias» y luego `accept:true` (o dos pestañas) suma el upsell a un pedido cuya compra ya se reportó por servidor (y por píxel del navegador) con 99.900; Meta/TikTok/GA4 quedan con valor menor. En marcas integradas, si la sincronización (cada 30 s) aún no tomó el pedido, el upsell entra y sale a la tienda (coherente); si ya lo tomó → 410 (coherente). En marcas no integradas siempre entra. También ocurre si el operador **sube** la cuenta regresiva después del pedido: la ruta pasa `upsellWindow(up.timerMinutes)` de la configuración ACTUAL (`upsell/route.ts:37`) mientras el envío diferido se programó con la ventana vieja (`route.ts:110-114`).
- Confirmado también por HTTP contra mi servidor (`probes/sonda_http.py upsell`):
  ```
  U1 rechazo: (200, {'totalCop': 99900, 'upsell': None})
  U1 capi_sent_at tras rechazo: t|99900
  U2 acepta DESPUÉS de rechazar: (200, {'totalCop': 119800, 'upsell': {'name': 'Collar', 'cop': 19900}})
  U2 en base: t|19900|119800        ← conversión ya enviada, total cambia después
  ```
- Corrección: en `order_add_upsell` exigir `capi_sent_at is null` (o columna `upsell_decided_at` que fije el rechazo) y guardar la ventana del pedido (`upsell_until` en el insert) en vez de recibirla de la configuración actual. Prueba: rechazo → aceptar = 410 y total sin cambio.

### A12-03 · MEDIO · Reintento con la misma `requestId` y otros datos: la página de gracias y el WhatsApp a la tienda muestran un pedido distinto al guardado
- `OrderForm.tsx:240` conserva `requestId` entre intentos (`??=`); si la primera respuesta se pierde (red) y el comprador cambia paquete/talla y reintenta, `createOrder` devuelve el pedido viejo (`supabaseStore.ts:179-193`, `created:false`) y la ruta mezcla la cotización NUEVA con el total VIEJO (`route.ts:121`: `{ ...q, qty: saved.quantity, totalCop: saved.totalCop }`). El cliente arma gracias y el mensaje de WhatsApp con sus `items` locales (`OrderForm.tsx:259`).
- Sonda HTTP (`probes/sonda_http.py replay`):
  ```
  R1 1.º: 201 LV-26DDE28D {'qty': 1, ..., 'totalCop': 99900, 'label': '1 unidad', 'extrasCop': 0}
  R2 2.º misma requestId, otro paquete/persona: 200 LV-26DDE28D {'qty': 1, 'subtotalCop': 299700, 'discountCop': 49700, 'totalCop': 99900, 'label': 'Pack x3', 'extrasCop': 15000}
  R2 en base: 1|[{"size": "S", "color": "Negro"}]|99900|Ana Pérez
  ```
  El comprador vería «Pack x3 · XXL×3 · total $99.900» y enviaría eso por WhatsApp (D-36), mientras el pedido real es 1×S. Riesgo de despacho/cobro equivocado en marcas no integradas (el WhatsApp es el canal de confirmación).
- Además (bajo): la búsqueda por `request_id` no filtra campaña ni marca: `R3 misma requestId en OTRA campaña: 200 LV-26DDE28D` devuelve el código de un pedido ajeno (la `requestId` es el `eventID` que reciben los píxeles del navegador).
- Corrección: en el caso `created:false`, comparar una huella (campaña, qty, items, total, teléfono) y responder 409 «ya registramos un pedido distinto» si no coincide; devolver SIEMPRE la cotización y los `items` guardados (no `...q`) y que el cliente use esos; generar `requestId` nueva cuando cambian oferta o datos tras un error.

### A12-04 · MEDIO (decide Andrés / asesoría legal) · La autorización del pedido no cubre el envío de datos a Meta/TikTok/Google
- `experience.ts:131-132` (texto por defecto): «tratar mis datos para **gestionar y entregar mi pedido**». Pero `conversions.ts:53-62,75-80` envía a Meta/TikTok teléfono y correo (SHA-256), ciudad (hash), **IP y user-agent en claro** y cookies `_fbp/_fbc/_ttp`, con finalidad publicitaria/medición. Un hash de teléfono sigue siendo dato personal seudonimizado; la finalidad y la transferencia a terceros (fuera del país) no están informadas en el texto que se guarda como prueba (D-42).
- El cumplimiento técnico de D-43 está bien (hash correcto: Meta `ph` con 57, TikTok `+57…`, `em` en minúsculas; sin datos en logs; tokens solo por entorno — `grep` de tokens en el repo: sin resultados).
- Corrección: añadir la finalidad «medición de publicidad con Meta/TikTok/Google» al texto por defecto (y exigirla en el editor cuando haya píxeles con token), o no enviar `ph/em` en CAPI salvo autorización específica; documentarlo en DECISIONES.

### A12-05 · BAJO · Prueba de autorización (marcas NO integradas): se guarda el texto vigente al enviar, no el que vio el comprador
- `route.ts:71` toma `campaign.experience.form.consent` al momento del POST; el cliente no envía versión del texto (`OrderForm.tsx:247` solo manda `policyVersion`, que existe solo para marcas integradas). Si el operador edita el texto mientras alguien llena el formulario, la base guarda un texto que esa persona no vio. El chat ya resolvió esto con `consentHash` (`api/chat/autorizar/route.ts:30`).
- Corrección: el cliente envía `consentVersion` (hash de `design.consent` expandido) y el servidor responde 409 `stale` si no coincide.

### A12-06 · BAJO · Conversión diferida solo en memoria del proceso
- `route.ts:112-115`: con upsell activo, si el comprador no decide, la compra se envía con `after()` + `setTimeout` de hasta 905 s. Verificado que funciona (`capi_sent_at - created_at = 00:02:05` con ventana 120 s, 3/3 pedidos), pero un reinicio/despliegue dentro de esa ventana la pierde sin reintento (no hay barrido de pedidos con `capi_sent_at is null` vencidos). Igual: si `sendPurchase` falla, el reclamo ya quedó hecho y no se reintenta (`conversions.ts:140-149`).
- Corrección: barrido periódico (como `storeSync`) que reclame conversiones de pedidos con ventana vencida y `capi_sent_at is null`.

### A12-07 · BAJO · Clave del permiso de upsell con valor por defecto conocido fuera de producción
- `upsellToken.ts:8` usa `"dev-salt-no-usar-en-produccion"` si falta `IP_HASH_SALT`; `instrumentation.ts` solo lo exige en producción y **omite la comprobación con `LOCAL_TEST_MODE=1`** (servidor de prueba en Tailscale). Ahí cualquiera que conozca un id de pedido podría firmar permisos. Mitigado: el id es UUID y solo lo ve el comprador. No pude comprobar el entorno del servidor 3247 (no leo `~/.config/live247`).
- Corrección: lanzar error si falta la sal en vez de usar la constante (como `hashIp`), o al menos exigirla también en `LOCAL_TEST_MODE`.

### A12-08 · MEDIO · Accesibilidad: el texto legal de autorización no alcanza contraste AA en 4 de 5 plantillas
- `checkout.css:4` `--mut = color-mix(tx 58 %, bg)`; `.co-consent` (`checkout.css:90`) usa `--mut` a 12,5 px sobre `--soft`. El control de contraste del editor (`experience.ts:465-466`) solo mide primario/texto y fondo/texto. Cálculo (fórmula WCAG del propio `contrast()`):
  ```
  live mut/soft 4.07 · boutique 3.81 · fresh 3.69 · night 5.70 · baby 3.27   (AA exige 4.5)
  ```
  Afecta justo al texto Ley 1581 y a etiquetas secundarias.
- Corrección: `--mut` ≥ 70 % o color de texto pleno en `.co-consent`; incluir `--mut` en la validación del editor.

### A12-09 · BAJO · UX/accesibilidad móvil del checkout (revisión de código)
1. `/v/[slug]/page.tsx:10` `maximumScale:1, userScalable:false`: por D-51/D-46 el checkout vive sobre el live, así que el formulario y el texto legal no se pueden ampliar (WCAG 1.4.4). iOS lo ignora; Android Chrome lo respeta. Decide Andrés (choque con D-51); alternativa: bloquear gestos solo en la capa del video (ya existe) y permitir zoom en la hoja.
2. Cuenta regresiva: `useCountdown` arranca en 0 (`OrderForm.tsx:85`, montado en fase «data»); en el primer render del upsell `expired` (`:314`) es `true` → parpadea «La oferta terminó» con el botón deshabilitado hasta el efecto. Inicializar con `seconds` al cambiar de fase o calcular `expired` solo tras arrancar.
3. Sin cuenta regresiva (`timerMinutes=0`) la ventana es 10 min sin indicador; si acepta después (o falla la red) `resolveUpsell` pasa a gracias sin el extra y **sin mensaje** (`OrderForm.tsx:284-288`).
4. Errores de campo sin `aria-describedby` ni región viva (`:299-301`); solo se hace scroll al primer inválido (`:237`), no se mueve el foco. El error de consentimiento está fuera del `<label>`.
5. Ventana de gracias del flujo compacto en `/t` (`:322`) con `role=dialog aria-modal` pero sin mover/atrapar foco ni cerrar con Escape.
6. `.co-unit select` a 14 px (`checkout.css:64`) → iOS hace zoom al enfocar el color en `/t`. Chips de talla `min-height:36px` (bajo 44 px recomendado).

## Verificado sin hallazgos (evidencia)
- **Precio en servidor** (HTTP contra mi servidor, campaña con pack x3 = 250.000 y XXL +5.000, upsell 19.900, ventana 120 s):
  ```
  H1 qty=3 XXL×3 → 201 total 265000 (250000 + 3×5000) extrasCop 15000
  H2 expectedTotal incorrecto → 409 stale «El precio cambió: ahora es $ 99.900»
  H3 qty=2 (no ofrecido) → 409 stale · H4 talla XS → 422 · H7 3 items para qty=1 → 422
  H6 totalCop/priceCop/discountCop del navegador → ignorados, total 99900
  ```
  La base exige `total = precio×qty − descuento + recargos + upsell` (`…000008_size_extras.sql:19-30`); con tope de precio 100 M (`campaignDraft.ts:167`) y qty ≤ 20 no hay desbordamiento de `integer`.
- **Upsell una sola vez / permiso**: 20 aceptaciones concurrentes → `P4 aplicados: 1`; ventana vencida → `P6 null`; token alterado → 410; token en otra campaña → 404; aceptar dos veces → idempotente (mismo total). HMAC con `timingSafeEqual`, expiración 15 min, ligado a pedido + campaña.
- **Conversión única**: `order_claim_conversion` solo la primera vez (prueba U-1 y U1 arriba); mismo `event_id` (= `requestId`) y mismo nombre de evento en navegador y servidor (Meta `Purchase`, TikTok `PlaceAnOrder`, GA4 `purchase` + `transaction_id`).
- **Ley 1581**: sin `consent:true` → 422 (también con `"true"` en texto); la base exige texto/versión/fecha (C-1).
- **Zonas (D-55)**: Medellín excluido → 422; Amazonas (departamento entero) → 422; municipio con espacio final → 422. El editor rechaza dejar 0 municipios (`experience.ts:450`), normalización descarta claves inválidas (`order.ts:22-33`).
- **Migración 8**: down sin permiso → `ERROR: Hay pedidos abiertos con recargo de talla…`; con permiso → respaldo 3 filas / 25.000, suma de totales 2.288.000 → 2.263.000; up → restaura 3 filas y 2.288.000, borra el respaldo.
- `npm test` en mi base: `ℹ tests 102 · pass 102 · fail 0`.

