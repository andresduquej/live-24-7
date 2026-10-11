# Auditoría A-011 — D-51 (live sin pausa/zoom, corazones, botón WhatsApp) y D-52 (chat guardado, autorización, seguimiento Botcake)

- Alcance: `git diff a9fc505 81b6102 -- . ':(exclude)docs'` (25 archivos, +1249/−18). Revisado sobre una copia `git archive 81b6102` en `audit-a011/src81` (repo sin tocar).
- Vigencia: ninguno de los archivos con hallazgos cambió entre 81b6102 y HEAD 2bb1a19 (`git diff 81b6102 HEAD --stat` de followupSync, chat/*, chatToken, LivePlayer y migración 10 = vacío; la migración 11 redefine `suppress_subject` y sigue sin tocar `chat_messages`). Los hallazgos siguen vigentes en HEAD.
- Base propia: `DB_NAME=live247a11 PG_PORT=55492 REST_PORT=55493` → `OK: API local…`, `check` → `OK: anon/authenticated sin acceso (24/24 denegados…)`.
- Pruebas del proyecto: `TEST_REST_URL=http://127.0.0.1:55493 npm test` → `tests 89 · pass 89 · fail 0`.
- Sondas propias: `audit-a011/src81/audit/probe.test.ts` (9 sondas, salida en `audit-a011/probe.out`). No hubo llamadas a servicios externos (Botcake simulado en 127.0.0.1).
- Nivel: revisión de código + pruebas contra Postgres/PostgREST local. Las rutas Next (`/api/chat*`, `/api/seguimiento/visita`) y la UI de D-51 se revisaron solo leyendo el código (sin servidor ni navegador).

## Resumen

| ID | Sev. | Tema |
|---|---|---|
| A11-01 | alto | Cualquiera puede autorizar el número de otra persona: no se verifica que el número sea suyo (sin doble opt-in) |
| A11-02 | alto | Reintentos sin límite cada 15 min; un tiempo agotado se trata como «no enviado» → WhatsApp duplicados indefinidamente |
| A11-03 | alto | La supresión (Ley 1581) no borra `chat_messages`: el teléfono y el texto quedan en el panel, ahora como «No ha autorizado», con enlace wa.me |
| A11-04 | alto | Se pierde la prueba de autorización: el upsert sobrescribe `consent_text` y `campaign_id` de un contacto existente, y la migración abre `UPDATE` sobre `leads` |
| A11-05 | medio | Doble envío posible con varias instancias: arriendo de 120 s frente a ~340 s en el peor caso; `finishFollowup` no comprueba quién tiene el arriendo |
| A11-06 | medio | Texto de autorización sin validar (≥20 caracteres) y sin enlace a la política de datos en la tarjeta |
| A11-07 | medio | El chat se guarda sin aviso y sin plazo de conservación; el panel muestra completos los números no autorizados (conocido: P-39/P-40) |
| A11-08 | medio | D-51: si falla la reanudación después del primer arranque, no aparece el botón ▶ y el video queda congelado sin aviso |
| A11-09 | bajo | El down de la migración 10 no devuelve `UPDATE` en `leads` (deja abierto el control de A-008 H-09) |
| A11-10 | bajo | Token de autorización reutilizable 30 min, sin límite de peticiones; el texto guardado puede ser distinto del que se mostró |
| A11-11 | bajo | Atribución: se acepta cualquier `ref` (inexistente o de otra marca) y cuenta como conversión |
| A11-12 | bajo | `hasOrderSince` usa la fecha de creación del contacto, no la de la autorización: una compra vieja anula el seguimiento nuevo |
| A11-13 | bajo | El `?r=` llega a los píxeles de Meta y TikTok en la URL de la página |
| A11-14 | bajo | Seguimiento activo por defecto en todas las campañas existentes; se pide autorización aunque no haya canal |
| A11-15 | bajo | D-51 menores: promesas de `play()` rechazadas sin capturar, carrera entre pause y ended, y `user-scalable=no` en toda la página, formulario incluido |

Verificado sin hallazgo:
- **Inyección en los filtros de PostgREST**: `listChat` usa un filtro de lista blanca (`FILTERS` en admin/chat/page.tsx). `refs` y `brandId` vienen de la base con restricciones. `since` va con `encodeURIComponent`. `getChatMessage`, `campaignSlugById` y `markRefVisit` validan con regex.
- **XSS en el panel**: no hay `dangerouslySetInnerHTML` (`grep -rn dangerouslySetInnerHTML src` vacío). `<mark>` y el texto pasan por el escape de React. El `href` usa `phone`, restringido por `^573[0-9]{9}$`.
- **Enumeración de `ref_code`**: 33^10 ≈ 1,5·10^15 combinaciones, 20 peticiones/10 min por IP y siempre responde 204 (no revela si el código existe).
- **SSRF y fuga del token de Botcake**: la base es constante, `pageId` se valida con regex y se codifica, y el token solo viaja en la cabecera. `why` y los registros no incluyen el token.
- **Texto guardado del lado del servidor**: el consentimiento sale de la campaña y no del navegador. `/api/chat` limita a 30 mensajes/10 min por IP con `clientIp` de proxy de confianza, y producción exige `TRUSTED_PROXY`.
- **Migración 10**: es idempotente (aplicada dos veces, rc=0), y up → down → up funciona. El down se niega si hay chat guardado.
- **D-51**: `.bigplay` (z-index 3) queda encima de `.tapshield` (z-index 2). El primer bloqueo de autoplay muestra ▶ a los 1,5 s, y tocar la capa también llama a `start()`. El zoom se bloquea con `touch-action:manipulation` (doble toque), `gesturestart` (pellizco en iOS) y el viewport. Solo cambia el sonido; `onClick` ya no pausa. YouTube va con `controls:0, disablekb:1`.

---

## A11-01 · alto · Opt-in de terceros: el número escrito no se verifica
**Evidencia**
- `src/app/api/chat/route.ts:29-41`: cualquier texto con un celular (`analyzeChat`) devuelve `ask.token`.
- `src/app/api/chat/autorizar/route.ts:16-27`: con ese token se crea el contacto y se programa el `send_flow`.
- Nada liga el número a quien escribe. Basta con `POST /api/chat {slug,name,text:"3001234567"}` → token → `POST /api/chat/autorizar {token}` para que Botcake escriba a ese número a los N min (`followupSync.ts:30`). No hace falta navegador.
- Por IP: 30 números/10 min ≈ 4 300/día. Con varias IP, sin tope.
- El caso legítimo también falla: «el número de mi hermana es 300…» → la tarjeta dice «tu WhatsApp 300 •••• 567» y la visitante autoriza en nombre de otra persona.

**Riesgo**: mensajes de marketing a quien nunca autorizó (Ley 1581, art. 9; política de opt-in de WhatsApp Business). Hay riesgo de reportes y de baja de calidad o bloqueo del número de la marca, además del costo de cada plantilla.

**Corrección**:
- (a) La opción más segura: en vez de «te escribimos», ofrecer «Recibir la oferta por WhatsApp» como enlace `wa.me/<marca>?text=…código <ref>`. La persona envía el primer mensaje, lo que prueba que el número es suyo, abre la ventana de 24 h y Botcake responde con el flujo.
- (b) Si se mantiene el envío saliente, que el primer mensaje sea una plantilla de confirmación con botón («¿Quieres recibir la oferta?») y que solo con su respuesta se envíe el enlace.
- (c) En cualquier caso, limitar las autorizaciones por número y marca por día y por IP en `/api/chat/autorizar`.

## A11-02 · alto · Reintentos infinitos y duplicados tras un tiempo agotado
**Evidencia**
- `src/server/followupSync.ts:32,36`: ante un error temporal o interno, vuelve a `pendiente` +15 min. No cuenta intentos ni tiene vencimiento.
- `src/server/botcake.ts:29,34`: un tiempo agotado de 10 s o un 5xx/429 se tratan como temporales, aunque Botcake pudo haber entregado el mensaje.
- Sonda S4 (Botcake responde 502): `S4 envíos al mismo número tras 5 ciclos: 5 estado: {"followup_state":"pendiente","followup_error":"Botcake HTTP 502 (success:false)"}`.
- Sonda S5 (Botcake responde 200 a los 11 s): `S5 … estado: {"followup_state":"pendiente","followup_error":"Botcake: tiempo agotado"}`. Queda para reenviarse.

**Riesgo**: si Botcake entrega pero responde lento o con 5xx, la persona recibe el mismo WhatsApp cada 15 min, sin fin. Es spam, va contra la política de WhatsApp y cuesta cada envío.

**Corrección**:
- Agregar `followup_attempts` y un tope (p. ej. 3). Pasado el tope o 24 h después de la autorización, marcar `fallido`.
- Tratar el tiempo agotado y el «error interno» después de llamar a `sendFlow` como «desconocido»: no reenviar automáticamente, sino marcar `revisar` en el panel.
- Si el `payload` de Botcake lo permite, enviar una clave de idempotencia.

## A11-03 · alto · La supresión no alcanza al chat
**Evidencia**
- `suppress_subject` (migración 9, l.118-135; redefinida en la 11, l.40-67) solo anonimiza `orders` y borra `leads`.
- `chat_messages.lead_id … on delete set null` (migración 10, l.18).
- Sonda S1: `S1 suprimidos: 1 chat tras supresión: {"phone":"573205097877","body":"la quiero, mi cel 3205097877","lead_id":null}`.
- Después de la supresión, el panel (`admin/chat/page.tsx:88-89`) muestra `+57320…` con enlace wa.me y la etiqueta «⚠️ No ha autorizado».
- `purge_old_data` no purga `chat_messages` (grep: sin `delete from chat_messages`).

**Riesgo**: una solicitud de supresión queda incumplida (Ley 1581, art. 8 e) y art. 15). El dato queda además a la vista, listo para contacto manual.

**Corrección**: en `suppress_subject`, para el teléfono (y el correo) del titular:
- borrar `chat_messages`, o anonimizarlos con `phone=null, email=null` y el texto reemplazado por `body='[suprimido]'`;
- cubrir también los números que aparecen escritos en `body` (regex de los últimos 10 dígitos).

Agregar una prueba de regresión y la purga por plazo (P-39).

## A11-04 · alto · Se sobrescribe la prueba de autorización y `leads` queda editable
**Evidencia**
- Migración 4, l.120-121: `revoke all on leads from service_role; grant select, insert, delete` («Solo lo que usa la app (A-008 H-09)»).
- Migración 10, l.99: `grant update on leads to service_role`.
- `chat_lead_upsert` (l.63-68), ante un conflicto: `consent_text = excluded.consent_text, campaign_id = excluded.campaign_id`, sin guardar fecha de la nueva autorización.
- Sonda S2: un contacto «Avísame» con `"TEXTO ORIGINAL AVISAME aceptado por el titular"` termina con `"TEXTO NUEVO DEL CHAT autorizo WhatsApp"`, el mismo `created_at` y `source` en `avisame`.
- Sonda S3: `PATCH leads.consent_text → 200 "Texto cambiado despues por la app"`.

**Riesgo**: se pierde la prueba de qué aceptó la persona y cuándo (Decreto 1377, art. 8), y el contacto deja de ser de solo inserción.

**Corrección**:
- Guardar cada autorización en una tabla aparte de solo inserción (`lead_consents(lead_id, source, text, campaign_id, at)`), o en columnas nuevas `chat_consent_text` / `chat_consent_at` sin tocar las existentes.
- Limitar el permiso a columnas: `grant update (followup_state, followup_next_at, followup_locked_until, followup_at, followup_error, last_visit_at, intent, ref_code) on leads`.

## A11-05 · medio · El arriendo se puede vencer a mitad del ciclo y el estado se puede pisar
**Evidencia**
- `followupSync.ts:9`: `claimFollowups(10, 120)`. Cada contacto, en el peor caso: `hasOrderSince` (hasta 8 s, `supabaseStore.ts:42`) + `campaignSlugById` (8 s) + `sendFlow` (10 s) + `finishFollowup` (8 s) ≈ 34 s. Diez contactos ≈ 340 s, más que los 120 s del arriendo.
- Sonda S5: con Botcake lento, un ciclo de 2 contactos duró 20,2 s.
- Sonda S6: `tomado por A: true y otra vez por B tras vencer el arriendo: true`.
- `finishFollowup` (`supabaseStore.ts`, PATCH `leads?id=eq.…`) no filtra por quién tiene el arriendo, así que un trabajador atrasado pisa el estado del otro.
- `startFollowupSync` corre en cada proceso (`instrumentation.ts`) y el guard `__lvFollowup` es solo por proceso.

**Riesgo**: dos instancias envían el mismo mensaje.

**Corrección**:
- Renovar o medir el arriendo por contacto: tomar de a 1, o usar un arriendo de 10 × 40 s, o cortar el ciclo si `Date.now()` se acerca al vencimiento.
- Escribir un `followup_lock_token` al tomar y exigirlo en `finishFollowup` (`…&followup_lock_token=eq.X`).
- Volver a comprobar `hasOrderSince` justo antes de `sendFlow` (ya está, pero solo al tomar).

## A11-06 · medio · Autorización débil
**Evidencia**
- `src/lib/experience.ts:189`: se acepta cualquier consentimiento de ≥20 caracteres.
- Sonda S9: `consent guardado: "Acepto los términos de uso y ya."`.
- El editor dice «Debe nombrar a la marca y a WhatsApp» (CampaignEditor), pero no se valida.
- La tarjeta (`LivePlayer.tsx:371`) muestra «…según su política» sin enlace a la política de datos de la marca.

**Corrección**:
- En `validateExperience`, exigir que el texto contenga `{marca}` (o el nombre), «WhatsApp» y la finalidad. Si no cumple, el guardado falla en vez de volver en silencio al texto por defecto.
- Mostrar el enlace a la política (la misma del formulario) dentro de la tarjeta y guardar su versión junto con la autorización.

## A11-07 · medio · Datos del chat: aviso, plazo y exposición (conocido: P-39/P-40)
**Evidencia**
- `chat/route.ts:31-35` guarda el texto, el teléfono y el correo de todo mensaje, aunque la persona responda «Ahora no». El campo de chat (`LivePlayer.tsx`) no avisa que se guarda.
- El panel muestra el número completo con wa.me a los no autorizados (`admin/chat/page.tsx:88-89`).
- No hay purga (ver A11-03).

**Corrección** (además de P-39):
- Aviso corto junto al campo.
- En el panel, enmascarar `maskPhone` cuando `!m.lead` y quitar el enlace wa.me.
- Opcional: no guardar `phone`/`email` (y redactar `body`) si no se autoriza dentro del plazo del token.

## A11-08 · medio · D-51: video detenido sin botón ▶ después del primer arranque
**Evidencia**
- `LivePlayer.tsx:343`: `{!ended && paused && !played.current && !autoplayGrace && <bigplay…>}`. Una vez arrancó, ▶ no vuelve a aparecer.
- La reanudación (`l.89`, `l.140`) es un único `void el.play()`. Si el navegador la rechaza (p. ej. iOS con sonido activado tras una llamada o con Ahorro de batería: `NotAllowedError`), no se reintenta ni se avisa.

**Resultado**: imagen congelada sin indicación. Solo se recupera tocando la capa, y el usuario no lo sabe. Se contradice con D-51 («si el sistema lo pausa se reanuda solo») y con el foco pedido (▶ cuando el navegador bloquea).

**Corrección**: `el.play().catch(() => setBlocked(true))` y mostrar ▶ cuando `paused && !ended && (blocked || !played.current) && !autoplayGrace`. Opcional: al rechazar con sonido, reintentar en silencio (`el.muted = true; el.play()`).

## A11-09 · bajo · El down de la migración 10 deja `UPDATE` sobre `leads`
**Evidencia**: `has_table_privilege('service_role','leads','UPDATE')` después del down (con `allow_chat_down=on`) → `update_leads_tras_down=true|cols=0|orders.ref_code=0`.

**Corrección**: en el down, `revoke update on leads from service_role;`.

## A11-10 · bajo · Token reutilizable y texto mostrado ≠ texto guardado
**Evidencia**
- `chatToken.ts`: el token no es de un solo uso y es válido 30 min. `/api/chat/autorizar` no llama a `allowSubmit`.
- Cada repetición sobrescribe `consent_text`/`intent`, aplaza `followup_next_at` y devuelve `fallido`/`sin_canal` a `pendiente` (migración 10, l.63-68).
- El texto mostrado viene de `/api/chat` en el momento del mensaje (`route.ts:39`). El guardado se recalcula de la campaña al autorizar (`autorizar/route.ts:25`). Si el admin lo edita en esos 30 min, no coinciden.

**Corrección**:
- Incluir en el token el hash del texto mostrado y comprobarlo, o guardar `ask/consent` en `chat_messages` al crear el mensaje.
- Uso único: rechazar si `chat_messages.lead_id` ya está puesto.
- Aplicar `allowSubmit` por IP.

## A11-11 · bajo · Atribución falsificable
**Evidencia**
- `solicitudes/route.ts:74` acepta cualquier `ref` que cumpla `[a-z0-9]{10}`. Sin clave foránea, sin comprobar marca o campaña.
- Sonda S8: un pedido de otro teléfono cuenta como conversión del contacto (`orders: 1`), y se guardó un pedido con un `ref` inexistente (`zzzzzzzzzz` → 1).

**Corrección**: al crear el pedido, guardar el `ref` solo si existe un contacto de la misma marca (subconsulta en `create_order` o validación previa).

## A11-12 · bajo · Compra anterior a la autorización anula el seguimiento
**Evidencia**
- `followupSync.ts:13`: `hasOrderSince(..., l.createdAt)`, con `created_at` del contacto.
- Sonda S7: contacto «Avísame» → compra → días después autoriza en otro live → `{"followup_state":"compro"}`, sin mensaje.
- Si el contacto quedó `enviado` por la campaña A, una autorización en B no programa nada, y el panel de B muestra «✅ Mensaje enviado».

**Corrección**: comparar desde la fecha de la autorización (nueva columna `chat_consent_at`) y conservar el seguimiento por campaña.

## A11-13 · bajo · El código personal llega a terceros
**Evidencia**: `LivePlayer.tsx:276-280` guarda `r` pero no lo quita de la URL. `pixels.ts:36-38,46` carga los píxeles de Meta y TikTok, que envían la URL completa de la página (con `?r=`, que identifica a una persona).

**Corrección**: `history.replaceState(null, "", location.pathname)` después de leer `r`.

## A11-14 · bajo · Seguimiento activo por defecto
**Evidencia**: `experience.ts:226` tiene `followUp.enabled: true`. Las campañas existentes, sin la clave, empiezan a pedir autorización con el texto por defecto. Con `flowId: 0` o sin Botcake, todo queda `sin_canal`, pero la persona recibe «¡Listo! Te escribimos al WhatsApp» (`reply`).

**Corrección**: dejarlo apagado por defecto, o no mostrar la tarjeta mientras la marca no tenga Botcake y `flowId`.

## A11-15 · bajo · D-51 menores
- `void el.play()` / `void video.current.play()` (`LivePlayer.tsx:66,72,81,89,140`) no captura el rechazo → `Unhandled promise rejection` en la consola.
- Al terminar un `<video>`, el evento `pause` llega antes que `ended`. El reintento de 150 ms depende de que React haya vuelto a renderizar (`endedRef`). Usar `el.ended` en la condición (`!el.ended && el.paused`).
- `v/[slug]/page.tsx:10`: `maximumScale:1, userScalable:false` aplica también al formulario de pedido (Sheet). Afecta a usuarios con baja visión (WCAG 1.4.4). Decisión de producto: se informa.
- En `Hearts.tsx`, los `setTimeout` de las ráfagas no se limpian al desmontar. Es menor.
