# Informe de auditoría A-007 (independiente)

- Repositorio: ~/proyectos/live-24-7 · alcance `git diff b5a9d97 95b427e` (HEAD a974ed9 solo añade el paquete).
- Nivel: permisos/sesiones + datos + concurrencia (alto).
- Revisión independiente: sesión sin historial del proyecto; solo paquete.md + código.
- Entorno de pruebas: copia en scratch (`git archive 95b427e`), base propia `live247a7` (PG 55452 / REST 55453). No se tocó `live247` ni el servidor 3247.

## Línea base verificada
- `db-local.sh up` + `check` en base propia: 20/20 denegados. `npm test` (copia con contenedor `live247a7-pg`): 46/46.
- Migración 000003: down → up → up de nuevo sin errores (idempotente); `check` sigue 20/20.
- Grants en tablas nuevas: solo postgres y service_role (anon/authenticated sin ninguno).

## Hallazgos (se completan a medida que se confirman)

### A7-01 · MEDIO · Logout "falla abierto": si la base no guarda la revocación, se informa éxito y el token sigue valiendo en las demás instancias
- `src/app/api/admin/logout/route.ts:12-16`: el error de `revokeSessionHash` solo se registra; la respuesta es igual (303 a /admin/login, cookie borrada en ESE navegador).
- Efecto: un token robado/copiado sigue siendo válido hasta 8 h en cualquier otra instancia (y en esta tras reinicio o en otro módulo), en cuanto la base vuelva. El operador cree que cerró sesión. Contradice "falla cerrado si la base no responde" y el objetivo de P-23 (revocación compartida).
- **Evidencia E2E** (app en scratch `next dev` :3297 + base propia): login OK → `/admin` 200; `docker stop live247a7-rest`; logout → `303 /admin/login` (igual que un éxito); BD de nuevo arriba → `admin_revoked_sessions` = 0 y `rpc/session_is_revoked` = false; reinicio del servidor (= otra instancia) → con la cookie "cerrada" `/admin`=200 y `pedidos.csv`=200. Control con BD arriba: 1 revocación guardada.
- Corrección: si `revokeSessionHash` falla, reintentar 1-2 veces y, si sigue fallando, responder 503 con mensaje "No se pudo cerrar la sesión en todos los dispositivos; reintenta o cambia SESSION_EPOCH" (sin borrar la cookie o borrándola pero avisando). Añadir prueba con store que lance.

### A7-02 · MEDIO · `admin_login_attempts` crece sin límite: `purge_old_data()` no la limpia y `login_reserve` solo borra la clave consultada
- `supabase/migrations/20261011000003_admin_security.sql:31` borra viejos solo `where key = p_key`; `20261010000001_init.sql:136-149` (`purge_old_data`) no toca las tablas nuevas.
- Evidencia (base propia): 1000 filas `ip:oldN` de hace 30 días + `login_reserve('ip:otra',…)` + `purge_old_data()` → siguen 1000 filas > 1 día.
- Efecto: cada IP distinta deja su fila para siempre (hash de IP con sal = dato seudonimizado, retención "intentos 1 día" de P-21 incumplida); un atacante con rotación IPv6/botnet hace crecer la tabla sin tope.
- Corrección: en `purge_old_data()` añadir `delete from admin_login_attempts where created_at < now() - interval '1 day'; delete from admin_revoked_sessions where expires_at < now();` (o borrar en `login_reserve` todas las filas viejas con un `LIMIT`); incluir el conteo en el jsonb y en la prueba de purga.

### A7-03 · BAJO · La BD no impide más de una fuente de video
- `20261010000001_init.sql:41` solo exige al menos una (`or`). Evidencia: `update campaigns set youtube_id=… where video_src is not null` → aceptado (`demo-bebes|f|t|M7lc1UVf-VE`, en transacción revertida). La app lo valida (`campaignDraft.ts:162-163`) y `LivePlayer.tsx:114` da prioridad a YouTube en silencio.
- Corrección: `check (num_nonnulls(mux_playback_id, video_src, youtube_id) = 1)` (editable por D-30).


### A7-04 · BAJO · `LOCAL_TEST_MODE=1` desactiva TODAS las comprobaciones de arranque fuera de Vercel, aunque APP_ORIGIN sea https de producción
- `src/instrumentation.ts:8-11`. Evidencia: `NODE_ENV=production LOCAL_TEST_MODE=1 APP_ORIGIN=https://live.example.com` (sin TRUSTED_PROXY, sal ni Supabase) → "arranca sin comprobaciones"; con `VERCEL=1` → bloquea (correcto).
- Efecto en un despliegue no-Vercel (el código soporta `TRUSTED_PROXY=nginx`) con la variable olvidada: sin TRUSTED_PROXY `clientIp()` devuelve `"local"` para todos (`store.ts:59`), así el límite "por IP" pasa a ser uno solo y **cualquiera bloquea el login del operador con 10 fallos**, ahora persistente en BD (probado: con clave `ip:<hash("local")>` 10 fallos → `e=limite` también para la contraseña correcta). Lo mismo ocurre hoy en la prueba por Tailscale: cualquier par de la red bloquea al operador. El aviso dice "APP_ORIGIN de bucle local" aunque no lo sea.
- Corrección: aceptar LOCAL_TEST_MODE solo si `APP_ORIGIN` es `http://` con IP privada/CGNAT (10/8, 172.16/12, 192.168/16, 100.64/10) o loopback; si no, lanzar error. Mensaje de aviso específico. Opcional: en modo local seguir exigiendo `IP_HASH_SALT`.

### A7-05 · BAJO · Las llamadas a la base no tienen tiempo límite: "falla cerrado" puede ser "se cuelga"
- `src/server/supabaseStore.ts:32` (`fetch` sin `signal`). Ahora la autorización de cada página/ruta del panel y el login dependen de esas llamadas (`adminGuard.ts:13`, `login/route.ts:24-26`).
- Evidencia: servidor TCP que acepta y no responde → `isSessionHashRevoked` sigue esperando a los 8 015 ms (Node no corta antes de ~300 s).
- Corrección: `AbortSignal.timeout(3000)` en `call()` (al menos para rutas de auth) para que el fallo cerrado sea rápido.

### A7-06 · BAJO · Las pruebas de integración ejecutan SQL contra el contenedor fijo `live247-pg`, aunque `TEST_REST_URL` apunte a otra base
- `tests/editor.test.ts:142`, `tests/metrics.test.ts:95`, `tests/supabaseStore.integration.test.ts:114`. Con una base aislada (`DB_NAME=…`, como sugiere el paquete) `npm test` crea datos en la base aislada pero **borra/consulta en la base por defecto de Andrés** (la limpieza del editor hace `delete from campaigns … brand 'Tienda X'` en `live247`), y deja basura en la aislada.
- Evidencia: `grep -n live247-pg tests/*.ts` (3 coincidencias). Para auditar se tuvo que copiar el repo y sustituir el nombre.
- Corrección: derivar el contenedor de una variable (`TEST_PG_CONTAINER ?? "live247-pg"`) o hacer la limpieza por PostgREST/RPC.

### A7-07 · BAJO · El iframe de YouTube sigue siendo alcanzable con teclado (no verificado en vivo, sin red)
- `src/app/globals.css` (`.ytframe{pointer-events:none}`) y `YouTubeVideo.tsx:113-125`: `pointer-events` no impide el foco por Tab; dentro del reproductor (aun con `controls:0`) hay enlaces (título / "ver en YouTube") que se abren con Enter. Requisito: "nada de YouTube… clicable".
- Corrección: `inert` en `.ytframe` (o `tabIndex=-1` + `aria-hidden` sobre el iframe tras `onReady`: `player.getIframe().setAttribute('tabindex','-1')`).

## Informativos
- **A7-I1** `login/route.ts:23-30`: si la reserva global lanza tras reservar la de IP, el intento de IP queda contado aunque no se verificó la contraseña (fallo cerrado, aceptable). El comentario de las líneas 14-15 ("de forma síncrona antes de cualquier await") quedó desactualizado: ahora la atomicidad la da `pg_advisory_xact_lock`. `getStore()`/`hashIp()` están fuera del try → 500 en vez de `e=servicio` si falta configuración.
- **A7-I2** Límite global: solo añade 1,5 s por petición y en paralelo no frena (probado: con 50 globales, acierto en 1,74 s). Fuerza bruta distribuida (muchas IP / rotación IPv6) solo queda limitada por scrypt. Coherente con el requisito "solo espera"; depende de la fortaleza de la contraseña.
- **A7-I3** `checkYouTubeEmbed` (`youtube.ts:15-17`): sin red o con estados raros devuelve "unknown" y se guarda igual (decisión documentada). oEmbed no detecta restricciones de edad/región/"para niños"; un video privado puede devolver 401 y mostrar el mensaje de "Permitir incorporación". Sin SSRF: URL fija, ID validado, `redirect:"error"`.
- **A7-I4** CSP: `script-src` incluye `https://www.youtube.com` completo; como ya hay `'unsafe-inline'` el riesgo añadido es marginal. `frame-src` no incluye `'self'` (hoy no hay iframes propios; probado que la cabecera sale así).
- **A7-I5** `parseYouTubeId`: `https://youtu.be/<ID>EXTRA` → `<ID>` (recorta en silencio); `javascript://youtube.com/…?v=<ID>` → `<ID>`. Inofensivo (solo sale un ID que cumple `^[A-Za-z0-9_-]{11}$`, también validado en BD).
- **A7-I6** Privacidad: el script `www.youtube.com/iframe_api` se carga desde youtube.com (no nocookie) en cada visita; conviene mencionarlo en el aviso de privacidad (P-25).
- **A7-I7** Con `ALLOW_MEMORY_STORE=1` en producción el límite y la revocación vuelven a ser por instancia (memoryStore); P-23 no se cumple en ese modo.

## Comprobaciones que pasaron (sin hallazgo)
- 15 logins erróneos en paralelo por HTTP → exactamente 10 `e=1` y 5 `e=limite`. 9 fallos + 1 acierto + 1 fallo → aún permitido (el acierto no cuenta); el 11.º fallo y luego la contraseña correcta → `e=limite`.
- Login con PostgREST caído → `e=servicio`; panel/CSV con BD caída → 401/redirección (falla cerrado).
- RPC nuevas: anon/authenticated sin EXECUTE ni acceso a tablas/secuencia (`db-local.sh check` 20/20). Funciones `security invoker` con `search_path` fijo; service_role conserva permisos.
- `session_revoke`: rechaza caducidad > 1 día y hashes no hex-64; idempotente.
- Todas las rutas/páginas del panel usan `isAdmin`/`guardMutation` (grep): no queda `verifySession` directo salvo en logout (que solo lo usa para decidir si revocar).
- `npx tsc --noEmit` OK; `npm test` 46/46 (en copia aislada).

## Resumen
| Severidad | Nº | IDs |
|---|---|---|
| Crítico | 0 | — |
| Alto | 0 | — |
| Medio | 2 | A7-01, A7-02 |
| Bajo | 5 | A7-03, A7-04, A7-05, A7-06, A7-07 |
| Informativo | 7 | A7-I1…I7 |

Limitaciones: sin red externa (no se probó el reproductor real de YouTube, oEmbed real ni Supabase real); `npm run build` no se ejecutó (en el repo sobrescribiría `.next`, que podría usar el servidor de Andrés; en la copia, node_modules enlazado provoca el pánico de Turbopack L-11).
