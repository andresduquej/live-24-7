# Auditoría A-010 · Integración Live 24-7 → tienda (commit a9fc505, diff e91b4b4..a9fc505)

**Alcance:** seguridad, integridad del envío, Ley 1581, migración 9 y cumplimiento del contrato (CONTRATO-integracion-live-v1, RESPUESTA-TIENDA-v1, RESPUESTA-LIVE-v1 §B/F/G).
**Independencia:** revisión hecha por un subagente con el contexto que dio el encargo (lista de archivos y focos), sin el historial de implementación.
**Entorno:** base aislada `live247a10` (PG 55472 / PostgREST 55473). No se tocó `live247`, el servidor 3247 ni el simulador 3901 (el simulador de las sondas usó un puerto aleatorio). No se modificó ningún archivo del repositorio.

## Pruebas ejecutadas (salida real)
- `DB_NAME=live247a10 PG_PORT=55472 REST_PORT=55473 bash scripts/db-local.sh up` → `OK: anon/authenticated sin acceso (24/24 denegados, incluidos objetos futuros)`.
- `TEST_REST_URL=http://127.0.0.1:55473 npm test` → `tests 83 · pass 83 · fail 0`.
- Sondas propias: `cache/scratch/audit-a010/probe.test.ts` (P1–P5, salidas citadas en cada hallazgo).
- SQL directo sobre `live247a10` (supresión, permisos, up/down de la migración 9).

## Resumen
| Severidad | Hallazgos |
|---|---|
| Alto | A10-01, A10-02, A10-03 |
| Medio | A10-04 … A10-13 |
| Bajo | A10-14 … A10-22 |

Sin hallazgos críticos. Verificado sin problemas: HMAC con `timingSafeEqual` y longitudes iguales, ventana de ±5 min y firma de un solo uso (TTL 10 min, mayor que la ventana); `anon`/`authenticated` sin acceso a `store_outbox`, `integration_nonces`, `outbox_claim`, `nonce_use` ni `suppress_subject` (14/14 denegados, abajo); ningún secreto ni dato personal en los logs nuevos (`storeSync.ts` solo registra `cfg.key` y los 8 primeros caracteres del id); el enlace de rastreo solo acepta `https://` y se pinta con `rel="noopener noreferrer"`; la marca de la supresión sale de la firma, nunca del cuerpo (no hay supresión entre marcas); la migración 9 se puede aplicar dos veces seguidas sin errores.

---

## A10-01 · ALTO · La supresión (Ley 1581) deja los datos personales en `store_outbox.body` y luego los envía a la tienda
**Evidencia:** `suppress_subject` (migración 9, l. 116-135) anonimiza `orders` y borra `leads`, pero no toca `store_outbox`. El cuerpo congelado guarda nombre, WhatsApp, correo y dirección.
```
select suppress_subject('9a790ae3-…', 'LV-7D1AEA08', null);            → 2
select o.nombres, o.telefono, s.body->'cliente', s.body->'direccion'->>'direccion' …
LV-7D1AEA08|[suprimido]|3000000000|t|{"correo": null, "nombre": "Ana Pérez", "whatsapp": "3001234567"}|Cra 43A # 1-50
```
Peor aún: un pedido suprimido que sigue en la cola, con el cuerpo ya congelado, se envía con los datos reales cuando le toque el siguiente intento:
```
LV-CD9F37EB|t|Ana Pérez|t      (cuerpo congelado con datos reales, done_at null, se reintenta en 6 h)
```
La tabla no tiene caducidad: el cuerpo vive mientras exista el pedido, y «Reintentar» lo reenvía (incluso los ya terminados).
**Corrección:** dentro de `suppress_subject`, en la misma transacción: `update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido' where order_id in (<pedidos suprimidos>)`. `processOutbox` y `retryOutbox` deben negarse si `orders.suppressed_at is not null`. Conviene además vaciar `body` cuando el envío termina bien (`done_at` con `store_state='enviado'`), porque la tienda ya tiene el hash, o poner un plazo de borrado.

## A10-02 · ALTO · Si se suprime un pedido que aún no salió, la tienda recibe un pedido con datos ficticios
**Evidencia (sonda P2):** pedido en cola sin cuerpo (dentro de la ventana del upsell) → `suppressSubject` → `releaseOutbox` → `processOutbox`:
```
P2 suppress→ 1
P2 tienda recibió: {"nombre":"[suprimido]","whatsapp":"3000000000","correo":null} "[suprimido]" | estado Live enviado
```
La tienda crea, reserva stock y manda a Pancake/Dropi un pedido imposible de entregar, y Live lo muestra como «✅ En la tienda».
**Corrección:** la misma de A10-01 (cerrar el envío al suprimir y que `processOutbox` compruebe `suppressed_at`). Si el pedido ya estaba en la tienda, la supresión debe venir de allá (la tienda es la responsable, A5); si viene de Live, hay que avisarle (ver A10-09).

## A10-03 · ALTO · Un upsell aceptado después de que el pedido salió nunca llega a la tienda
**Evidencia (sonda P1):** el comprador rechaza (`/upsell` con `accept:false` llama a `releaseOutbox`), el pedido sale, y con el mismo token acepta dentro de la ventana:
```
P1 addUpsell→ 35900 | Live total 35900 upsell 12900 | tienda total 23000 líneas 1 | storeState enviado
```
`order_add_upsell` (migración 7, l. 51-62) solo exige `status='capturado'`, `upsell_cop=0` y la ventana; no sabe nada de la cola. Hay más caminos naturales a la misma carrera:
- `storeSendAfter` se calcula con el reloj del servidor de la app y el `timerMinutes` vigente al crear el pedido (`solicitudes/route.ts:79-81`). `order_add_upsell` usa el reloj de la base y el `timerMinutes` vigente **al aceptar** (`upsell/route.ts:37`). Si el admin sube el temporizador (p. ej. de 5 a 15 min) o los relojes difieren más de 5 s, el upsell se acepta con el pedido ya enviado.
- Hay una carrera entre `claimOutbox`/`integrationContext` y `freezeOutboxBody`: el cuerpo se arma con el pedido leído antes.

Resultado: Live cobra (y reporta a Meta/TikTok) $35.900, la tienda despacha $23.000 sin el collar, y el pedido queda «enviado» sin alerta (el panel solo muestra la diferencia de totales).
**Corrección:** que el upsell sea imposible una vez congelado el cuerpo, de forma atómica: en `order_add_upsell`, `… and not exists (select 1 from store_outbox where order_id = p_order and (body is not null or locked_until > now()))`. También: guardar en el pedido la ventana con la que se creó (`upsell_until`) y usarla en los dos sitios con el reloj de la base, y no llamar a `releaseOutbox` con `accept:false` si después se permite `accept:true` (o invalidar el token al decidir).

## A10-04 · MEDIO · Arriendo de 60 s menor que una tanda de 10 envíos, y cierre sin comprobar quién tiene el arriendo
**Evidencia:** `storeSync.ts:19` toma 10 filas con arriendo de 60 s y las procesa en serie. Cada fila puede tardar hasta 8 s en `postOrder` (+4 s de `getPolicy` en `politica_desactualizada`, + 4-5 llamadas a la base): 10 × 8 s = 80 s > 60 s. Otra instancia vuelve a tomar las últimas filas mientras la primera sigue. Además:
- `freezeOutboxBody` (`supabaseStore.ts:272`) usa `body=is.null` pero no comprueba si congeló algo; la instancia que pierde envía **su** cuerpo (`storeSync.ts:44-46`), no el guardado. Si el pedido cambió entre medias (A10-03), la tienda responde `clave_reutilizada` → «por revisar».
- `finishOutbox` y `updateStoreFields` (`supabaseStore.ts:276, 297`) no exigen el arriendo: una instancia retrasada puede pisar `store_state='enviado'` o reprogramar una fila ya terminada.

La idempotencia de la tienda evita los pedidos duplicados, pero no los estados incorrectos.
**Corrección:** arriendo de al menos 10 × (8 + 4) s más margen, o mejor uno por fila con un token (`locked_by uuid`). `finishOutbox`/`updateStoreFields` deben filtrar por `locked_by`. `freezeOutboxBody` debe devolver el cuerpo guardado (`return=representation`; si viene vacío, releer) y enviar siempre ese.

## A10-05 · MEDIO · «Reintentar» un pedido «sin enviar» se rinde al primer fallo temporal
**Evidencia (sonda P3):** `GIVE_UP_MS` se mide desde `store_outbox.created_at` (`storeSync.ts:84`), y `retryOutbox` no lo reinicia.
```
P3 tras 73 h: sin_enviar
P3 retryOutbox→ true
P3 tras reintentar y 1 fallo: sin_enviar {"attempts":1,"done":true,"err":"HTTP 503"}
```
El contrato §6 promete reintentos con espera creciente después de «Reintentar». Hoy hay un solo intento.
**Corrección:** añadir `retry_from timestamptz` (o reiniciar `created_at`) en `retryOutbox` y medir las 72 h desde ahí.

## A10-06 · MEDIO · Un solo pedido con un dato fuera de rango detiene toda la consulta de estados
**Evidencia (sonda P4):** `pollStatuses` no aísla los errores de cada pedido (`storeSync.ts:104-116`). Un `totalCOP` mayor que `integer` (u otra violación de la restricción) hace fallar el PATCH y aborta la vuelta:
```
P4 pollStatuses lanzó: estado tienda: HTTP 400
```
Como la lista se ordena por `store_checked_at asc nullsfirst` y no se marca la consulta, el mismo pedido queda primero en cada ciclo y **ningún** pedido vuelve a actualizarse (bloqueo permanente). En `processOutbox`, el mismo valor en un 201 cae en el `catch` con «error interno»: el pedido se reenvía cada 6 h para siempre, nunca llega a «sin enviar» y el panel muestra «⏳ Enviando» aunque la tienda ya lo tiene.
**Corrección:** `try/catch` por pedido en `pollStatuses` que guarde al menos `store_checked_at`. Acotar `asInt` (0 ≤ v ≤ 2.147.483.647). Al «error interno» aplicarle también el límite de 72 h y un `store_error`.

## A10-07 · MEDIO · La tienda pisa el estado que el admin pone en Live, y lo que cambia el admin en Live no llega a la tienda
**Evidencia (sonda P5):** el admin marca `cancelado` en Live y la siguiente consulta lo devuelve a lo que dice la tienda:
```
P5 status tras consulta: capturado
```
(`storeSync.ts:52` y `:115` copian `estado` en `orders.status`). El panel sigue ofreciendo el selector de estado en los pedidos de marcas integradas, pero ese cambio no se envía a la tienda. Un «cancelado» en Live no detiene el despacho real.
**Corrección:** en los pedidos con `store_state` no nulo, dejar el estado de solo lectura en el panel (la tienda manda, decisión 1) o pedir a la tienda un endpoint de cancelación. Si se mantiene el selector, que no se sobrescriba en silencio.

## A10-08 · MEDIO · Si la política de la tienda no está disponible, todos los pedidos de la marca quedan «por revisar»; el texto aceptado puede no ser el que se mostró
**Evidencia:** `solicitudes/route.ts:63-78`: si `getPolicy` devuelve null (tienda caída al arrancar, sin caché), se usa el texto de la campaña y `consentStoreVersion=null`. Después `tienda.ts:57` envía como `version` el hash de Live, que la tienda no reconoce → `422 politica_desactualizada` → «por revisar» (`storeSync.ts`, caso `politica_desactualizada`), un pedido tras otro, sin aviso. Además, la página guarda el texto que muestra (`withStorePolicy`, caché de 10 min por proceso) y el POST vuelve a pedir la política: si cambia entre que se pinta la página y se envía el pedido, se guarda como aceptado un texto que el comprador no vio. El cliente no envía la versión que aceptó.
**Corrección:** en marcas integradas, no aceptar pedidos sin política de la tienda (503 con «intenta en un momento») o encolar el pedido marcando que falta la política. El formulario debe enviar la `version` mostrada y el servidor rechazar (409, como `expectedTotalCop`) si no es la vigente ni la anterior.

## A10-09 · MEDIO · Contrato: falta el reenvío simétrico de la supresión y no se borran las «sesiones» prometidas
**Evidencia:** RESPUESTA-TIENDA A5 y RESPUESTA-LIVE §A (A5) y L-E: «Si Live recibe una solicitud directa, borra lo suyo y la reenvía a la tienda». `grep -rn supresion src` solo encuentra el endpoint de entrada: no hay llamada saliente ni flujo de solicitud directa. RESPUESTA-LIVE §A dice «borra pedidos, contactos «Avísame» y sesiones», pero §G y `suppress_subject` solo anonimizan pedidos y borran contactos.
**Corrección:** implementar L-E (o marcarlo como pendiente en §G) y corregir el texto de §A para que diga lo que de verdad se hace.

## A10-10 · MEDIO · La supresión conserva identificadores indirectos y no borra los contactos por correo
**Evidencia:** `suppress_subject` (l. 125-133) conserva `store_guide`, `store_carrier` y `store_tracking_url`. Con la guía, la página pública de la transportadora suele mostrar el nombre y la dirección del destinatario. Conserva también `municipio`/`departamento`/`dane_code`. Los `leads` se borran solo por WhatsApp: un contacto «Avísame» con el mismo `correo` del pedido (columna `leads.email`) sobrevive, y el `correo` del pedido se pone en null **antes** de usarlo para buscar.
**Corrección:** poner en null `store_guide`/`store_tracking_url` (y, si no hacen falta para métricas, `direccion` ya se borra; valorar `municipio`). Antes de anonimizar, recoger los `correo` de los pedidos afectados y borrar también los `leads` con `lower(email)` igual, de la misma marca.

## A10-11 · MEDIO · Endpoint de supresión: si falla la base después de gastar la firma, la tienda recibe 409 «firma_repetida» al reintentar
**Evidencia:** `supresion/route.ts:17` registra la firma (`useNonce`) **antes** de `suppressSubject` (`:29`). Si este falla, devuelve 503 (`:31`), pero el reintento con la misma firma recibe `409 firma_repetida`, que la tienda puede tomar por «ya hecho». La supresión se pierde en silencio. La consulta a la base (`integratedBrands`, `:15`) además ocurre antes de validar la firma, en cada petición anónima, sin límite de tasa.
**Corrección:** hacer firma y supresión en una sola RPC transaccional (`nonce_use` + `suppress_subject`), o borrar la firma si la supresión falla. Documentar que 409 significa «reenvía con fecha y firma nuevas». Cachear `integratedBrands` unos segundos y aplicar el `allowSubmit` por IP que ya existe.

## A10-12 · MEDIO · Migración 9: el down no se puede repetir y un up después de un down deja pedidos huérfanos
**Evidencia (base live247a10):**
```
--- down #1                 (con set live247.allow_store_down='on')  → sin errores
--- down #2
ERROR:  relation "store_outbox" does not exist
LINE 2:      and exists (select 1 from store_outbox where done_at is...
```
La guarda (`…down.sql` l. 4-11) usa `to_regclass(...) is not null and exists (select … from store_outbox …)` en una sola expresión, que se planifica entera aunque la tabla no exista. Después, al volver a aplicar el up:
```
respaldo_borrado | pendientes | outbox | huérfanos (pendiente_envio/config sin fila en la cola)
t                | 1          | 0      | 3
```
El up restaura `store_state` desde `orders_store_backup`, pero la cola se borró: esos pedidos nunca se envían y «Reintentar» no los recupera (`retryOutbox` exige una fila `done_at not null`, `supabaseStore.ts:287`). El respaldo tampoco guarda `store_checked_at`, `store_send_after` ni los cuerpos congelados.
**Corrección:** separar la guarda (`if to_regclass(...) is not null then if exists(...)`, o `execute`). En el up, después de restaurar, recrear la cola: `insert into store_outbox (order_id, brand_id, next_at) select id, brand_id, now() from orders where store_state in ('pendiente_envio','config') on conflict do nothing`. Que `retryOutbox` cree la fila si no existe.
Permisos verificados bien: `anon`/`authenticated` no leen `orders_store_backup` (`permission denied`) y solo `postgres`/`service_role` tienen grants. El up repetido no da errores.

## A10-13 · MEDIO · Si falta el token o la URL al crear el pedido, el pedido de una marca integrada nunca va a la tienda, y nadie se entera
**Evidencia:** `solicitudes/route.ts:75`: el pedido entra a la cola solo si `tiendaConfig(campaign.storeKey)` existe en ese momento. Si una marca con `store_key` (cuya campaña se publicó con la exigencia de SKU, `admin/campanas/route.ts:88-103`) pierde `TIENDA_TOKEN_<CLAVE>` o `TIENDA_URL` en un despliegue, todos sus pedidos quedan con `store_state=null`: el panel no los muestra como pendientes y añadir el token después no los recupera. Con varias instancias y `.env` distintos, el resultado depende de cuál atiende. §G lo describe como comportamiento esperado («sin token, la marca sigue sin integrar»), pero para una marca que ya opera por la tienda es una pérdida silenciosa.
**Corrección:** decidir con `brands.store_key` (dato de la base), no con el entorno: encolar siempre, y que `processOutbox` ponga «config» si falta el token (eso ya existe). Al arrancar en producción, avisar o fallar si hay marcas con `store_key` sin token.

## A10-14 · BAJO · Contrato B2: no se respeta «menos de 1 solicitud por segundo por marca»
**Evidencia:** `storeSync.ts:135` `while ((await processOutbox(store)) === 10) {}`: vacía la cola sin pausa. Después de una caída, el atraso se envía en ráfaga, y la consulta de estados suma hasta 20 GET seguidos. La tienda corta en 60/min (`429`, el simulador lo implementa). No se pierde nada (429 es temporal), pero se incumple lo prometido en RESPUESTA-LIVE §A (B2).
**Corrección:** un `await sleep(1000)` por envío, o un límite por `storeKey`.

## A10-15 · BAJO · El cuerpo se arma con el catálogo vigente al enviar, no con el del pedido
**Evidencia:** `integrationContext` (`supabaseStore.ts:268-269`) lee `options.skus` y `upsell.sku` de la campaña **actual**. Entre la compra y el envío (hasta 16 min, o días con «Reintentar» si el cuerpo no se congeló, por ejemplo tras un error de SKU) el admin puede cambiar los SKU o el producto del upsell: se envía un SKU que no corresponde a lo que se vendió, o el SKU del upsell nuevo con el precio del anterior.
**Corrección:** guardar en el pedido el SKU de cada unidad y del upsell al crearlo (o al aceptarlo).

## A10-16 · BAJO · «Reintentar» aparece donde no sirve
**Evidencia:** `admin/page.tsx`: el botón sale con `config` (la fila no está terminada, así que `retryOutbox` devuelve false → «No se pudo reintentar») y con `por_revisar` por `total_distinto`, `clave_reutilizada` o `politica_desactualizada`, donde reenvía el mismo cuerpo congelado y obtiene la misma respuesta. Con `enviado` no se muestra, pero la ruta (`reintentar/route.ts`) sí lo acepta: pone el pedido en `pendiente_envio` y deja de consultarse hasta el siguiente envío.
**Corrección:** mostrarlo solo con `sin_enviar` y `por_revisar` por SKU. En `config`, ofrecer «enviar ahora» (`next_at=now()`). En la ruta, negar `enviado`.

## A10-17 · BAJO · Si la tienda dice 404 de un pedido enviado, no hay alerta
**Evidencia:** `storeSync.ts:108`: `no_existe` solo actualiza `store_checked_at`. Un pedido «✅ En la tienda» que la tienda no tiene (restauración de su base, error del lado de ellos) queda así 30 días.
**Corrección:** con `no_existe`, poner `store_state='por_revisar'` y un `store_error`, o volver a encolarlo con el mismo cuerpo (es idempotente).

## A10-18 · BAJO · `TIENDA_URL` acepta http y `fetch` sigue redirecciones
**Evidencia:** `tienda.ts:19` acepta `http://` hacia cualquier host. `postOrder`/`getOrderState`/`getPolicy` usan `fetch` sin `redirect: "manual"`: un 307/308 reenvía el cuerpo con los datos personales a otro origen (el token se quita entre orígenes, el cuerpo no). La URL sale del entorno (no la controla un atacante), así que el riesgo es una mala configuración.
**Corrección:** `redirect: "error"`, y exigir `https:` salvo para hosts internos (lista `api`, `localhost`, rangos privados), como dice el contrato §5.1.

## A10-19 · BAJO · Idempotency-Key: Live acepta UUID v1-v8 y el contrato pide v4
**Evidencia:** `solicitudes/route.ts:12` (`[1-8]` en la versión). El navegador genera v4 con `crypto.randomUUID`, pero un cliente modificado podría mandar otra versión. Si la tienda valida v4 estrictamente, respondería `422 datos` y el pedido quedaría «rechazado por la tienda» sin remedio.
**Corrección:** `[4]` en la regex, o confirmar con la tienda que acepta cualquier UUID.

## A10-20 · BAJO · Pedidos borrados lógicamente siguen saliendo
**Evidencia:** `integrationContext` (`supabaseStore.ts`, consulta `orders?id=eq.…&select=*,…`) no filtra `deleted_at=is.null`, a diferencia de `getOrder` (`:228`). Hoy nada pone `deleted_at`, así que es solo defensa en profundidad.
**Corrección:** añadir `&deleted_at=is.null` y cerrar el envío si el pedido está borrado.

## A10-21 · BAJO · Filtros de PostgREST sin validar en métodos internos
**Evidencia:** `freezeOutboxBody`, `finishOutbox` y `updateStoreFields` (`supabaseStore.ts:272-300`) meten `orderId` en la URL sin la regex que sí tienen `releaseOutbox`, `integrationContext` y `retryOutbox`. Hoy todos los ids vienen de la base o de una ruta que valida UUID, y `ordersToPoll` solo mete fechas ISO. No es explotable hoy.
**Corrección:** la misma validación (`^[0-9a-f-]{36}$`) o `encodeURIComponent` en los tres.

## A10-22 · BAJO · Contrato B1: desviación pendiente de que la tienda la acepte
**Evidencia:** B1 pide que Live refresque la política y reintente ante `politica_desactualizada`. Live (§G) deja el pedido «por revisar» sin reintentar. Está bien argumentado (no reenviar con un texto que el comprador no aceptó), pero es un cambio unilateral del contrato.
**Corrección:** pedir a la tienda que confirme por escrito la desviación y el margen de 24 h de la versión anterior antes del staging conjunto.

---

### Limitaciones
- No se probó contra la tienda real (Vendure): solo contra `scripts/tienda-sim.ts`, que escribió el mismo equipo de Live.
- A10-04 (arriendo y concurrencia) se sustenta en el código y en el cálculo de tiempos, sin reproducir dos instancias.
- No se revisó el resto del panel ni las rutas anteriores a e91b4b4.
