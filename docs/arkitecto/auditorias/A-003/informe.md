# Informe de auditoría A-003 — live-24-7 (main @ 120351a)

Alcance: editor de campañas, auth/adminGuard/store/rateLimit, funciones SQL de init (allow_submit, purge_old_data, revocaciones).

Formato: ID | Severidad | Archivo:línea | Hallazgo | Evidencia | Recomendación

## Hallazgos

### A3-01 | Media | src/app/api/admin/login/route.ts:16 + src/lib/rateLimit.ts:6 | Bloqueo del panel por el tope global de login
Hallazgo: el tope global `loginall:global` (50/15 min) cuenta todos los intentos (también los correctos) y se evalúa ANTES de verificar la contraseña. Un atacante con ≥5 IPs (10 intentos por IP pasan el filtro por IP y suman al global) agota el tope y lo mantiene renovado cada 15 min: el operador legítimo no puede entrar ni con la contraseña correcta (DoS persistente del panel). Además, al ser en memoria, en despliegues con varias instancias el tope real se multiplica por instancia (no protege contra fuerza bruta distribuida de forma uniforme).
Evidencia: lectura de código: `if (!allow("login:"+ip,10,…) || !allow("loginall:global",50,…)) return redirect("?e=limite")` antes de `verifyPassword`.
Recomendación: el tope global no debe bloquear sin más; opciones: contar solo fallos, aplicar retraso progresivo en vez de corte, o permitir que una contraseña correcta pase aunque haya tope (verificando antes y descartando el resultado si es fallo). Persistir el contador en BD (como allow_submit) si se despliega en serverless.

### A3-02 | Media | src/server/store.ts:41-48 | `clientIp` cae a un valor compartido ("local"/"desconocida") sin fallar en producción
Hallazgo: si en producción falta `TRUSTED_PROXY` (o con `vercel` falta `x-real-ip`), todas las peticiones comparten la misma clave. Consecuencias: (a) 10 intentos de login de cualquiera bloquean al operador; (b) `allowSubmit` limita a 10 pedidos cada 10 min para TODA la tienda (pérdida de ventas); (c) eventos limitados globalmente a 300/10 min. A diferencia de `IP_HASH_SALT` (H-08), no hay comprobación que impida arrancar mal configurado; solo está en PENDIENTES P-22.
Evidencia: store.ts:48 `return "local"`; hashIp sí lanza error sin sal en producción, clientIp no.
Recomendación: en producción (NODE_ENV=production y sin ALLOW_MEMORY_STORE) lanzar error o registrar alerta si `TRUSTED_PROXY` no es `vercel`/`nginx`; en modo vercel, rechazar/registrar cuando falta `x-real-ip` en lugar de agrupar en "desconocida".

### A3-03 | Baja | src/server/auth.ts:30-45, src/app/api/admin/logout/route.ts:5-8 | Sesión sin revocación en servidor
Hallazgo: la sesión es un token HMAC sin estado; el logout solo borra la cookie del navegador. Un token copiado sigue siendo válido hasta 8 h después de "cerrar sesión" y no hay forma de revocarlo salvo rotar `ADMIN_SESSION_SECRET` (que expulsa a todos). Tampoco cambia al rotar la contraseña.
Evidencia: verifySession solo comprueba firma, rol y expiración; logout no toca estado de servidor.
Recomendación: incluir en el payload una "generación" (p. ej. derivada del hash de la contraseña o un contador en BD/env) y validarla; documentar el procedimiento de revocación de emergencia (rotar el secreto).

### A3-04 | Media | supabase/migrations/20261010000001_init.sql:140-143 | purge_old_data nunca anonimiza pedidos que quedan en estados abiertos ni los borrados lógicamente
Hallazgo: solo anonimiza pedidos con status en ('entregado','rechazado','cancelado'). Un pedido olvidado en 'capturado'/'confirmado'/'despachado' (frecuente en contra entrega) o marcado con `deleted_at` conserva nombre, teléfono, dirección y correo indefinidamente, contra la política de conservación declarada (365 días).
Evidencia: cláusula `and status in ('entregado','rechazado','cancelado')`; no hay condición sobre `deleted_at`.
Recomendación: anonimizar también pedidos abiertos con antigüedad > N días (p. ej. 365, o cerrarlos automáticamente como 'cancelado' tras X días) y los de `deleted_at` no nulo; añadir prueba SQL.

Evidencia adicional A3-03 (dinámica): tras `POST /api/admin/logout` (303), reutilizar la misma cookie en `GET /admin/campanas` → 200 (sesión sigue válida).

### A3-05 | Baja | src/app/api/admin/campanas/route.ts:38,55 | Validación de comentarios en servidor más débil que en el editor; rompe la edición posterior
Hallazgo: el servidor solo exige `name`/`text` no vacíos sin recortar ni filtrar caracteres de control. Acepta nombre " " (solo espacio) y texto con saltos de línea. Al reabrir la campaña, `formatComments` genera "0:01  : linea1\nlinea2": `parseComments` produce un comentario con nombre vacío y un error de línea, y el operador ya no puede guardar sin rehacer los comentarios. Público: se muestra un comentario de «Marca» con nombre en blanco.
Evidencia: POST con `comments:[{"t":1,"name":" ","text":"linea1\nlinea2"}]` → 201; en BD `display_name='[ ]'`, `body='linea1\nlinea2'`.
Recomendación: en `toDraft` recortar `name`/`text`, rechazar `\r`, `\n` y controles (`/[\u0000-\u001f\u007f]/`), y exigir longitud ≥1 tras recortar; idealmente mover estas reglas a `validateDraft` para que cliente y servidor compartan exactamente las mismas; añadir `check (btrim(display_name) <> '')` en BD.

### A3-06 | Baja | src/app/api/admin/campanas/route.ts:57-65, src/lib/campaignDraft.ts:135, supabase/migrations/20261011000001_editor.sql:20,33,41,61 | Errores de datos del cliente devuelven 503 "Intenta de nuevo"
Hallazgo: valores que pasan la validación JS pero fallan en SQL se reportan como fallo transitorio: `startSeconds`/`t` > 2^31-1 (sin tope superior), `id` con prefijo `mem-` aceptado por `optId` en modo Supabase (cast `::uuid` falla), producto de otra marca o campaña inexistente (P0002). El operador reintenta inútilmente y los logs se llenan de falsos incidentes.
Evidencia: `startSeconds:3000000000` → 503; `id:"mem-zzz"` → 503.
Recomendación: tope superior en `validateDraft` (p. ej. startSeconds y t ≤ 86400, como en /api/eventos); aceptar `mem-` solo con store en memoria; mapear P0002/22P02/22003 a 404/422 con mensaje claro.

### A3-07 | Baja | src/app/admin/campanas/[id]/page.tsx:8,21 | Ruta del editor acepta ids `mem-*` con Supabase y responde 500
Hallazgo: el regex admite `mem-…` siempre; con store Supabase la consulta `id=eq.mem-abc` falla y la página lanza error (500) en vez de 404. No expone datos (requiere sesión) pero es un error no controlado.
Evidencia: `GET /admin/campanas/mem-abc` con sesión → 500.
Recomendación: aceptar `mem-` solo si `getStore().kind === "memory"`; envolver `getCampaignDraft` en try/catch → notFound o mensaje.

### A3-08 | Info | supabase/migrations/20261011000001_editor.sql:17-20,46 | El payload decide qué marca se sobrescribe
Hallazgo: al editar una campaña, `brand.id` viene del cliente; enviar el id de otra marca reasigna la campaña y sobrescribe nombre/WhatsApp de esa otra marca (afecta a todas sus campañas). Tampoco hay control de concurrencia (última escritura gana; los comentarios se reemplazan completos). Con un único operador es aceptable, pero un error del cliente o dos pestañas abiertas pueden alterar datos de otras campañas sin aviso.
Evidencia: lectura de código (`update brands … where id = v_brand` sin relación con la campaña previa; `update campaigns` sin versión).
Recomendación: al editar, si `brand.id` difiere del actual de la campaña, exigir confirmación explícita; añadir columna `updated_at`/versión y rechazar con 409 si cambió desde que se abrió el editor.

Evidencia adicional A3-04 (dinámica, BD local): pedido 'capturado' con created_at = hace 800 días → `purge_old_data()` devuelve `pedidos_anonimizados: 0` y el pedido conserva nombre, teléfono y dirección. (Fila de prueba borrada.)

### A3-09 | Info | supabase/migrations/20261010000001_init.sql:118-128 | allow_submit no valida sus parámetros
Hallazgo: con `p_window_seconds` negativo borra todos los intentos de esa IP y siempre permite; con `p_max <= 0` siempre deniega. Hoy los parámetros los fija el servidor (10, 600 s) y solo service_role puede ejecutarla, así que no es explotable; es una defensa ausente ante un error de configuración futuro.
Evidencia: `allow_submit('audit-a3',1,-100)` dos veces seguidas → t, t.
Recomendación: `if p_max < 1 or p_window_seconds < 1 then raise exception …`.

### A3-10 | Info | src/lib/rateLimit.ts:3-21 | Límites en memoria por instancia
Hallazgo: login y eventos usan mapas en memoria; en Vercel (serverless, varias instancias, arranques en frío) los topes no son globales y se reinician. El tope de pedidos sí es persistente (allow_submit). Complementa A3-01.
Recomendación: para login, usar un contador persistente (tabla tipo submit_attempts) antes de producción.

## Verificado como correcto
- Permisos SQL (BD local con roles simulados de Supabase): `save_campaign`, `allow_submit`, `purge_old_data`, `orders_touch` → EXECUTE solo para `service_role`/`postgres`; anon/authenticated sin EXECUTE ni privilegios de tabla; ninguna función es SECURITY DEFINER; todas fijan `search_path = public`. `db-local.sh up`: "14/14 denegados, incluidos objetos futuros".
- `save_campaign` es atómica (una función = una transacción); el producto debe pertenecer a la marca indicada; `video_delete_after` solo se fija al crear.
- Ruta `/api/admin/campanas`: sin Origin → 403; Origin ajeno → 403; sin cookie → 401; cookie con firma falsa → 401; cuerpo `null` → 400; 70 KB con Content-Length y en chunked → 413 (readBody corta por bytes reales).
- `toDraft` reconstruye el borrador campo a campo (no hay asignación masiva); `status` restringido a lista blanca; URLs de video/portada solo https y hosts Mux (`https://stream.mux.com@evil.com/…` → 422).
- Páginas `/admin/campanas`, `/nueva`, `/[id]` comprueban `isAdmin()` y redirigen; React escapa los textos (sin `dangerouslySetInnerHTML` en el editor).
- auth.ts: scrypt asíncrono con comparación en tiempo constante; HMAC-SHA256 comparado con `timingSafeEqual`; secreto ≥32 caracteres exigido; cookie HttpOnly + SameSite=Strict + Secure en HTTPS/producción; expiración 8 h.
- `sameOrigin` con `APP_ORIGIN` usa origen fijo; `clientIp` no confía en el primer valor de XFF.
- `rateLimit` separa mapas por propósito y descarta lo más antiguo (no vacía todo).
- `getPublishedCampaign` filtra `status=published` y producto activo.
- `npm test` con TEST_REST_URL=http://127.0.0.1:55433: 32/32 pasan.

## Limitaciones
- No se ejecutó la prueba dinámica de bloqueo de login (A3-01/A3-02) para no dejar el panel del servidor compartido bloqueado 15 min; se sustenta en lectura de código.
- No se verificó el comportamiento en Supabase real (default privileges de `supabase_admin`, pg_cron) ni la configuración de despliegue (TRUSTED_PROXY/APP_ORIGIN); solo BD local con roles simulados.
- No se revisó el reproductor público ni memoryStore más allá de `saveCampaign`.
- Filas de prueba creadas (campaña audit-a3-x1, su marca/producto/comentario, pedido AUDITA3-OLD, intentos 'audit-a3') borradas; repositorio sin cambios.
