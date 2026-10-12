# A-013 · Informe de auditoría independiente

Alcance: `git diff 828184d~1 1b2d89a -- . ':(exclude)docs'` (D-56 vitrina, correcciones A-012 / migración 13, D-58 `GET /api/integracion/lives` / migración 14, P-47 accesibilidad).
Copia auditada: `git archive 1b2d89a` en `cache/scratch/audit-a013/repo` (node_modules copiado; Turbopack no acepta el enlace simbólico). Base aislada `live247a13` (55512/55513), `next dev` propio en 127.0.0.1:3913 sin `TIENDA_URL`, secretos HMAC **de prueba** inventados para dos marcas de la base aislada. Sondas en `cache/scratch/audit-a013/probes/`.
Revisión independiente: sin historial de implementación; leí `A-012/evaluacion.md`, `A-012/informe.md`, D-56..D-58 y `LIVE-EN-PANEL-TIENDA.md`.

## Línea base
- `TEST_PG_CONTAINER=live247a13-pg TEST_REST_URL=http://127.0.0.1:55513 npm test` → `tests 107 · pass 107 · fail 0`.
- Migraciones 13 y 14: `down ×2` y `up ×2` sin error (los `down` devuelven `order_add_upsell` idéntica a la de la migración 11). Permisos tras subir:
  `brand_live_summary|anon|f · authenticated|f · service_role|t`; igual para `order_upsell_decline` y `order_add_upsell`. Ninguna es `SECURITY DEFINER` (`prosecdef=f`).
- CSP medida con `curl -D -` (una sola cabecera CSP por respuesta):
  - `/v/demo-bebes` y `/t/demo-bebes`: `img-src 'self' data: blob: https://*.mux.com https://i.ytimg.com https:`; `script-src` y `connect-src` **sin cambios** (misma lista de píxeles).
  - `/admin` (307), `/`, `/api/integracion/lives`: `img-src 'self' data: blob: https://*.mux.com https://i.ytimg.com` (cerrado). ✔
  - `Referrer-Policy: strict-origin-when-cross-origin` global → los hosts de las fotos solo reciben el origen, no `/v/<slug>?r=…`.

## Resumen
| # | Sev. | Tema |
|---|---|---|
| A13-01 | MEDIO | A12-03 sigue abierto para datos personales/variante: misma `requestId` con otro nombre, teléfono o dirección → 200 con el pedido viejo; gracias y WhatsApp muestran los datos nuevos |
| A13-02 | BAJO | Condición del 409 por reintento con el signo invertido: reintento idéntico tras aceptar el upsell → 409 «pedido distinto» y el navegador genera un pedido nuevo (duplicado) |
| A13-03 | BAJO | El barrido de conversiones envía «Purchase» de pedidos suprimidos (Ley 1581) y cancelados/rechazados; sin `client_user_agent` Meta probablemente descarta el evento web |
| A13-04 | MEDIO | `GET /api/integracion/lives`: la firma se valida sobre la consulta **re-serializada por Next** (`URLSearchParams`), no sobre la enviada; con fechas ISO completas (`:` `+`) la firma natural da 401, y fechas mal formadas o `+05:00` sin codificar caen en silencio al periodo por defecto |
| A13-05 | MEDIO | `desde/hasta` AAAA-MM-DD se interpretan en UTC: «ventas de hoy» del panel queda desplazado 5 h respecto a Colombia (19:00–24:00, la franja fuerte del live, cae en el día siguiente) |
| A13-06 | MEDIO | P-47: el foco «a la fuerza» del título de gracias se re-aplica en cada render: dentro del live el foco vuelve al título en <0,5 s y el teclado/lector no puede llegar a «WhatsApp» / «Volver al live» |
| A13-07 | MEDIO (decide Andrés) | Cuenta regresiva «Precio del live termina en» que no cambia el precio y se reinicia en otra pestaña: riesgo de publicidad engañosa (Ley 1480) |
| A13-08 | BAJO | La galería de fotos del pedido solo aparece en flujo por pasos con variantes; en producto simple, flujo compacto o `/t` nunca se ve |
| A13-09 | BAJO | Residuo A12-05: si la política de la tienda aparece entre que se pinta el formulario y se envía, se guarda la política (no vista) e ignora `consentHash`; y las validaciones `stale` corren antes del replay idempotente |
| A13-10 | BAJO | Validación del texto legal supone marca de 60 caracteres; base y editor permiten 80 → una campaña válida puede dar 503 en todos los pedidos |

Verificado sin hallazgo: CSP (admin cerrado; script/connect sin cambios); `safeUrl` (solo https, sin credenciales, ≤500), dedupe y tope 6; «precio antes» solo si `> precio` (`LivePlayer.tsx:236`; `price_cop > 0` en la base evita «-100 %»); cuenta regresiva persiste al recargar y desaparece al vencer sin cambiar precio (navegador, ver A13-07); `aria-describedby` → id del error correcto en los 5 campos inválidos y foco al primero (navegador); `order_upsell_decline`: rechazo y luego aceptar → 410 y `upsell_decided_at` fijado; `upsell_until − created_at = 00:05:59.99` con `timerMinutes=5`; `consentHash` correcto → 201, distinto → 409 `stale`, ausente → 201; FNV-1a recorre puntos de código (emoji igual en navegador y servidor); barrido sin doble envío con dos barridos en paralelo; ventana de upsell máx. 900 s < 20 min del barrido; aislamiento por marca de `/lives` (marca 1 → `aud-ca8af49c`, marca 2 → `aud-b5236139`), fecha vencida → 401, sin datos de compradores (claves: `slug,nombre,estado,url,visitas,pedidos,ventasCOP,upsellPct,creado`), `X-Forwarded-Host` no altera `url`, POST → 405; migraciones 13/14 idempotentes y reversibles; permisos solo `service_role`.

## Hallazgos

### A13-01 · MEDIO · A12-03 parcialmente cerrado: reintento con otros datos personales devuelve el pedido viejo como éxito
- `src/app/api/solicitudes/route.ts:110` solo compara `campaignId`, `quantity` y total. No compara nombre, teléfono, dirección, municipio ni variantes (talla/color de igual precio). El informe A-012 (sonda R2) cambiaba también la persona.
- El cliente conserva `requestId` entre fallos (`OrderForm.tsx:246` `??=`) y arma gracias y el WhatsApp con su `order` e `items` locales (`OrderForm.tsx:266`).
- Sonda `probes/sonda.ts replay` (R2), misma `requestId`, 2.º envío con otro nombre, dirección y teléfono:
  ```
  R2 1.º: 201 LV-697CD45D | 2.º otros datos: 200 LV-697CD45D {"qty":1,...,"totalCop":23000,...}
  R2 en base: LV-697CD45D|Ana Pérez|Calle 10 # 20-30|3001234567
  ```
  El comprador corrige la dirección tras «Sin conexión», ve «pedido confirmado» con la dirección nueva y envía ese WhatsApp; la base (y la tienda) despachan a la vieja.
- Corrección: guardar una huella del cuerpo normalizado (datos + items + total + campaña) al crear y exigir igualdad en el replay (409 `replay` si difiere), o devolver el pedido guardado completo y que gracias/WhatsApp se armen SOLO con lo guardado. Alternativa mínima en el cliente: regenerar `requestId` cuando cambie cualquier campo tras un fallo.

### A13-02 · BAJO · 409 «pedido distinto» ante un reintento idéntico cuando el upsell ya se sumó (signo invertido)
- `route.ts:110`: `saved.totalCop !== q.totalCop - (saved.upsellCop ?? 0)`. Con upsell aplicado `saved.totalCop = base + up`, la condición compara `base + up` con `base − up` → siempre «distinto». Debería ser `saved.totalCop - (saved.upsellCop ?? 0) !== q.totalCop` (como ya hace la línea 134).
- Sonda R1 (mismo cuerpo, misma `requestId`, tras aceptar el upsell):
  ```
  R1 1.º pedido: 201 LV-FFB3B949 total 23000 upsell? true
  R1 upsell aceptado: 200 {"totalCop":35900,"upsell":{"name":"Collar de conchitas","cop":12900}}
  R1 mismo cuerpo, misma requestId: 409 {"message":"Ya registramos un pedido distinto ...","replay":true}
  R1 en base: LV-FFB3B949|1|35900|12900
  ```
- Impacto: con `replay:true` el navegador borra `requestId` (`OrderForm.tsx:258`) y el siguiente envío crea un **segundo pedido**. Por la interfaz actual es difícil llegar (tras el 201 el formulario pasa a upsell), por eso BAJO; pero cualquier reintento automático/cliente externo lo dispara. Agregar la regresión (crear → aceptar upsell → reenviar igual ⇒ 200 mismo código).

### A13-03 · BAJO · Barrido de conversiones: envía pedidos suprimidos y cancelados; evento web sin agente de usuario
- `src/server/supabaseStore.ts:760-764` (`pendingConversions`) filtra solo `capi_sent_at is null`, `deleted_at is null` y edad; no `suppressed_at` ni `status`. `conversionSync.ts:645` envía con `ip:""`, `userAgent:""`.
- Sonda `probes/barrido.ts` (fetch externo interceptado, sin red; token CAPI falso solo en el proceso de la sonda), dos barridos simultáneos:
  ```
  suppress_subject: 1
  pendientes: cancelado, normal, suprimido
  barridos simultáneos → enviados: 3 3 | capi_sent_at: cancelado=true normal=true suprimido=true
  avisos: 0 | llamadas a la API externa (interceptadas): 3
    enviado: order_id LV-4DB1E0F9 valor 23000 ph 74bb4af1983d ua undefined ip undefined url http://x/v/aud-b5236139   ← cancelado
    enviado: order_id LV-0B455A3A valor 23000 ph 857c20cd782d ua undefined ip undefined ...                       ← suprimido
  ph de 573000000000 (suprimido): 857c20cd782d
  ```
  ✔ No hay doble envío (3 llamadas para 3 pedidos con dos barridos en paralelo: el reclamo atómico funciona). ✗ Se reporta a Meta la compra de un titular que pidió supresión (con el teléfono comodín `3000000000` cifrado, compartido por todos los suprimidos) y compras canceladas hasta 24 h después. El contador `n` devuelve 3 y 3 (cuenta intentos, no envíos): cosmético.
- Meta exige `client_user_agent` en eventos `action_source:"website"` por la API de conversiones (documentación de Meta; no lo verifiqué contra Meta porque no hay red externa). Si se rechaza, el pedido ya quedó reclamado y el evento se pierde igual que antes de A12-06.
- Corrección: en `pendingConversions` añadir `suppressed_at=is.null&status=not.in.(cancelado,rechazado)` y marcar (claim sin envío) los excluidos; guardar el user-agent truncado (y opcionalmente fbp/fbc) en el pedido hasta enviar la conversión, o usar `action_source` que no lo exija cuando falte.

### A13-04 · MEDIO · Firma de `GET /api/integracion/lives`: canonicalización implícita de Next, no documentada
- `src/app/api/integracion/lives/route.ts:45` firma `u.pathname + u.search` de `req.url`. Next entrega la consulta **re-serializada** (equivale a `"?" + searchParams.toString()`), no los bytes enviados. `LIVE-EN-PANEL-TIENDA.md` dice «ruta con consulta» con un ejemplo que solo funciona por ser AAAA-MM-DD simple.
- Sonda `probes/lives2.ts` (firma calculada con distintas formas de la misma consulta):
  ```
  "?hasta=2026-10-11T00:00:00Z"        → tal_cual=401 | URL_search=401 | searchParams_toString=200
  "?hasta=2026-10-11T00:00:00+05:00"   → tal_cual=401 | ... | searchParams_toString=200(hasta 2026-10-12T01:01:12.252Z)  ← «+» = espacio → fecha inválida → ahora
  "?hasta=2026-10-11T00:00:00%2B05:00" → tal_cual=401 | ... | searchParams_toString=200(hasta 2026-10-10T19:00:00.000Z)
  "?desde=2026-10-01&x=a%20b"          → tal_cual=401 | ... | searchParams_toString=200
  ```
  y `probes/lives.ts`:
  ```
  L3 consulta reordenada (firma con otro orden): 401
  L6 fecha basura tras AAAA-MM-DD (?desde=2026-10-01xyz): 200 desde=2026-09-12T01:00:52Z (periodo por defecto, sin error)
  L9 parámetro duplicado (?desde=2026-10-01&desde=2020-01-01): 200 desde=2026-10-01 (toma el primero)
  ```
- No permite falsificar (lo firmado y lo interpretado salen del mismo objeto), pero: (a) la tienda que siga el documento con timestamps recibirá 401 intermitentes según su librería HTTP; (b) un valor inválido no da 422 sino datos de otro periodo; (c) depende de un detalle interno de Next (si cambia, se rompe la integración).
- Corrección: definir una forma canónica explícita y documentarla: aceptar solo `desde`/`hasta` con regex completa `^\d{4}-\d{2}-\d{2}$` (422 si viene otra cosa o parámetros desconocidos/duplicados) y firmar `"<X-Fecha>.GET /api/integracion/lives?desde=…&hasta=…"` reconstruido por el servidor en orden fijo. Añadir prueba de firma por HTTP.

### A13-05 · MEDIO · Periodos en UTC: «hoy» del panel desplazado 5 h
- `route.ts:48` usa `Date.parse("AAAA-MM-DD")` = 00:00 **UTC** (19:00 del día anterior en Bogotá). Sonda L4: `?desde=2026-10-01` → `desde=2026-10-01T00:00:00.000Z`. El resumen pide «ventas del live hoy / 7 / 30 días» (`LIVE-EN-PANEL-TIENDA.md` §1). Un pedido de las 20:00 del 11 oct (hora Colombia) es `2026-10-12T01:00Z` y cae en «mañana». Pasar una fecha con zona tampoco sirve en la práctica por A13-04 (`+05:00` sin codificar → fecha ignorada).
- Además `hasta` es exclusivo: `hasta=2026-10-11` excluye todo el 11 (no documentado).
- Corrección: interpretar AAAA-MM-DD en `America/Bogota` (00:00-05:00), documentar `hasta` inclusivo (sumar 1 día) y añadir prueba con un pedido a las 20:00 hora Colombia.

### A13-06 · MEDIO · Accesibilidad (P-47): el título de gracias roba el foco en cada render
- `src/components/OrderForm.tsx:133`: `ref={(el) => el?.focus({ preventScroll: true })}` es una función nueva en cada render; React la desengancha (null) y la vuelve a llamar con el elemento en **cada** render, así que el foco vuelve al `<h2>`. Dentro del live el `ThanksCard` se re-renderiza continuamente (LivePlayer cambia `time`, espectadores, chat y el «tick» de la cuenta regresiva cada segundo). Igual patrón en la ventana de `/t` (`:376`, `ref={(el) => el?.focus()}`; además el `div` padre se enfoca después del `h2`, así que el título nunca queda enfocado ahí).
- Navegador (Chromium vía CDP, recursos https externos bloqueados, `/v/demo-bebes`, pedido real a la base aislada):
  ```
  tras gracias: H2  «¡Gracias por tu pedido! 🎉»
  t=0 tras enfocar botón: BUTTON co-link «Volver al live»
  después: BUTTON ... | después: BUTTON ... | después: H2 «¡Gracias por tu pedido! 🎉» | después: H2 ...
  -- Tab real (Input.dispatchKeyEvent) --
  tras Tab: A Enviar mi pedido por What
  {"muestras":5,"en_h2":4,"primera_vez_h2_ms":200,"robos":1}
  ```
  Con teclado o lector de pantalla no se puede usar «Enviar mi pedido por WhatsApp» (el canal de confirmación D-36) ni «Volver al live»; el lector re-anuncia el título una y otra vez. Es peor que antes de P-47 (sin foco).
- Corrección: enfocar una sola vez al montar (`useEffect(() => ref.current?.focus({ preventScroll: true }), [])` con `useRef`), o un callback ref estable (`useCallback`). En `/t`, enfocar solo el título (o solo el diálogo) y añadir Escape/trampa de foco (A12-09 §5 sigue pendiente). Regresión: enfocar el botón, esperar 2 s, `document.activeElement` sigue siendo el botón.

### A13-07 · MEDIO (decide Andrés) · Cuenta regresiva que afirma «Precio del live termina en» sin que el precio cambie
- `src/lib/experience.ts:545` texto por defecto `"⚡ Precio del live termina en"`; `LivePlayer.tsx:211-232` y la nota del editor (`CampaignEditor.tsx:186`) dejan claro que «al terminar solo desaparece: el precio no cambia». Además se guarda en `sessionStorage` (por pestaña): en otra pestaña, otra sesión o al volver mañana, la «oferta» empieza de cero; el «precio antes» (-23 %) sigue mostrándose al vencer.
- Navegador: `⚡ Precio del live termina en 00:54` → recarga `00:36` (persiste) → al vencer `sin cuenta | precio: $ 99.900 $ 129.900` (mismo precio y mismo tachado).
- Riesgo: afirmación objetiva falsa sobre el precio/urgencia → publicidad engañosa (Ley 1480 de 2011, art. 30) y prácticas de la SIC; D-33/D-56 la tratan como «simulación editable», pero el texto por defecto no es una simulación neutra. No soy asesor legal: decide Andrés.
- Corrección propuesta: texto por defecto neutro («⚡ Oferta del live») o que la cuenta sea real (al vencer, el servidor deja de aceptar ese precio); como mínimo, que el editor advierta que el texto no debe afirmar un cambio de precio que no ocurre.

### A13-08 · BAJO · La galería del pedido casi nunca se muestra
- `OrderForm.tsx:393` exige `phase === "offer"`, que solo existe con `design.flow === "steps" && hasPick` (`:165,168`). Con producto sin variantes o flujo compacto el formulario empieza en «data» y la galería no aparece; `/t/[slug]/page.tsx` no pasa `images`. Navegador (`demo-bebes`, sin variantes): `{"gallery":false,"imgs":["https://img.a13.invalid/1.jpg|"]}` (solo la miniatura del encabezado). El editor promete «todas, en el pedido» (`CampaignEditor.tsx:145`).
- Corrección: mostrar la galería en la primera fase visible (oferta o datos) y pasar `images` en `/t`; o ajustar el texto del editor.

### A13-09 · BAJO · Residuos de A12-05 y orden de validaciones frente al replay
- (a) `route.ts:70` solo compara versión si el navegador la envió y `:74` ignora `consentHash` cuando hay política. Si al pintar `/v` la tienda no respondió (`withStorePolicy` devuelve la campaña sin `policyVersion`, `storePolicy.ts:13-14`) y al enviar ya responde, se guarda `policy.texto`, que el comprador no vio. Corrección: con política vigente y `body.policyVersion === undefined` → 409 `stale`.
- (b) Las respuestas 409 `stale` (precio, versión, `consentHash`) se evalúan **antes** de `createOrder`. Un reintento legítimo (respuesta perdida) tras un cambio del operador recibe 409, el comprador recarga (nueva `requestId`) y queda un segundo pedido. Corrección: buscar primero por `requestId`; si existe, aplicar la regla de replay y devolver ese pedido.

### A13-10 · BAJO · Texto legal validado con marca de 60 caracteres; se permiten 80
- `experience.ts:518` valida con `"M".repeat(60)`; la base (`brands_name_check: length(name) between 2 and 80`) y el editor (`campaignDraft.ts:163`, `admin/campanas/route.ts:29`) admiten 80.
- `probes/marca80.ts`:
  ```
  largo plantilla: 591 | guardada tras normalizar: 591
  validateExperience.consent: (sin error)
  legalText con marca de 60: 697
  legalText con marca de 80 (permitida por la base y el editor): null
  ```
  Con una marca de 61–80 caracteres, todo pedido de esa campaña responde 503 (`route.ts:77-79`). También puede pasar al renombrar la marca después.
- Corrección: validar con 80 (máximo real) o con el nombre real de la marca al guardar campaña y al renombrar la marca.

## Observaciones (sin severidad)
- `legalText` reemplaza U+200D (ZWJ): «👨‍👩‍👧» se guarda como «👨 👩 👧» (sonda `consent`). El texto guardado difiere levemente del mostrado; la huella no se afecta (se calcula sobre el texto sin normalizar en ambos lados).
- `img-src https:` en `/v` y `/t` permite que un operador ponga como «foto» un recurso de rastreo de cualquier dominio (antes solo los de píxeles). El panel es de confianza y `Referrer-Policy` limita la fuga a origen; considerar una lista de hosts de imágenes o un proxy propio si se abre el panel a marcas.
- `/lives` admite repetir la misma petición firmada durante ±5 min (documentado; solo lectura). Mensaje sin separación de dominio respecto a la supresión (`<fecha>.<cuerpo JSON>` vs `<fecha>./api/…`): hoy no colisionan porque un cuerpo JSON no empieza por `/`; conviene prefijar método/uso en la firma.
- `sweepConversions` devuelve el número de intentos, no de envíos (3 y 3 en dos barridos con 3 envíos reales).
- `verifyUpsellToken` (`upsell/route.ts:18`) llama a `key()` fuera del `try`: en producción sin `IP_HASH_SALT` daría 500 sin JSON (en la práctica `hashIp` ya impide operar sin sal salvo `ALLOW_MEMORY_STORE=1`).
- No verifiqué `next start` (solo `next dev`) para la re-serialización de la consulta de A13-04; la prueba por HTTP debería hacerse también en el modo de producción.

## Limpieza
- `next dev` 3913 detenido, `DB_NAME=live247a13 ... db-local.sh down`, `node_modules` de la copia borrado. No se tocaron 3247, 3901, `live247` ni `live247t`; ningún archivo del repositorio modificado.
