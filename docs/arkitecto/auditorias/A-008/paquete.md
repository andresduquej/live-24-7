# A-008 · Paquete de auditoría
Repositorio: ~/proyectos/live-24-7 · main@22a1f4c · base: 7c3e2e1 (`git diff 7c3e2e1 22a1f4c`)
Nivel: datos personales (Ley 1581), entradas públicas, XSS/inyección, CSP, migraciones.

## Alcance
- Migración `20261011000004_live_experience{,.down}.sql`: columna `campaigns.experience` (jsonb), `scheduled_comments.kind`, tabla `leads`, `save_campaign` redefinida.
- `src/lib/{experience,liveFeed,lead,uuid,order}.ts`, `src/app/api/avisos/route.ts` (pública), `src/app/api/admin/contactos.csv/route.ts`, `src/app/admin/contactos/page.tsx`, `src/components/{LivePlayer,Sheet,NotifyForm,OrderForm,CampaignEditor,AdminNav}.tsx`, `src/server/{supabaseStore,memoryStore,types,publicCampaign}.ts`, `src/app/api/admin/campanas/route.ts`, `next.config.ts` (`frame-src` ahora permite `https:`), `scripts/db-local.sh`.
- Requisitos: la configuración de la experiencia se normaliza siempre (sin caracteres de control y URLs solo https); el texto de autorización de un contacto sale de la campaña y no del navegador; el contacto requiere autorización; el endpoint público tiene límite por IP; el mensaje de WhatsApp lleva el pedido completo; los roles públicos no tienen acceso a `leads`.
- Decisión de producto fuera de discusión: los espectadores y entradas simulados (D-33) los asumió Andrés. Audita su implementación, no la decisión.

## Comprobaciones
`bash scripts/db-local.sh check` (24/24), `TEST_REST_URL=… npm test` (56/56), `npx tsc --noEmit`.

## Limitaciones
- Sin red externa.
- No toques el servidor `100.66.75.77:3247` ni la base `live247`; usa una base propia: `DB_NAME=live247a8 PG_PORT=55462 REST_PORT=55463`, con `TEST_PG_CONTAINER=live247a8-pg`.
- No ejecutes `npm run build` en el repositorio, porque sobrescribe `.next`.
