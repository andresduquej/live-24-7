# A-007 · Paquete de auditoría
Repositorio: ~/proyectos/live-24-7 · main@95b427e · base de comparación: b5a9d97
Nivel: permisos/sesiones + datos + concurrencia (alto).

## Alcance
1. **P-23**: límite de intentos de login y revocación de sesiones del panel en la base de datos.
   - Archivos: `supabase/migrations/20261011000003_admin_security{,.down}.sql`, `src/server/{adminGuard,auth,types,supabaseStore,memoryStore}.ts`, `src/app/api/admin/{login,logout,pedidos/estado,pedidos.csv}/route.ts`, `src/app/admin/page.tsx`, `scripts/db-local.sh`.
   - Requisitos: compartido por todas las instancias (Vercel) y persistente entre reinicios; 10 fallos/IP/15 min y 50 global (solo espera, no bloquea); un acierto no cuenta; falla cerrado si la base no responde; roles públicos sin acceso.
2. **D-32**: fuente de video YouTube por ID.
   - Archivos: `src/components/YouTubeVideo.tsx`, `src/components/LivePlayer.tsx`, `src/server/youtube.ts`, `src/lib/campaignDraft.ts` (parseYouTubeId, YT_ID), `src/app/api/admin/campanas/route.ts`, `next.config.ts` (CSP), `src/app/globals.css`, columna `youtube_id` en `init.sql` y `editor.sql`.
   - Requisitos: interfaz propia sobre el iframe, nada de YouTube visible ni clicable; corte 1 s antes del final; comprobación oEmbed al guardar sin SSRF; CSP mínima.
3. `src/instrumentation.ts`: `LOCAL_TEST_MODE`, que nunca debe aplicar en Vercel ni debilitar producción.

## Reglas vigentes
- Supabase solo desde el servidor (service_role), con RLS sin políticas; anon y authenticated sin permisos, también sobre objetos futuros.
- D-30: las migraciones son editables mientras Supabase real esté vacío.
- Los secretos nunca van en el repositorio.

## Comprobaciones
- `bash scripts/db-local.sh up|reset|check` (Docker `live247-pg` 55432, PostgREST 55433).
- `TEST_REST_URL=http://127.0.0.1:55433 npm test` → 46/46.
- `npx tsc --noEmit` y `npm run build`.

## Limitaciones
- Sin red hacia servicios externos.
- El servidor de prueba en `100.66.75.77:3247` lo usa Andrés: **no lo reinicies ni ejecutes `db-local.sh reset`**. Si necesitas una base, levanta una aparte con `DB_NAME`/`PG_PORT`/`REST_PORT` distintos y bórrala al final.
