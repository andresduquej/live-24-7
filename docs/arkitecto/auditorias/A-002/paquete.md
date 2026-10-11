# Auditoría A-002 · Live 24-7 (ronda 2)

- Repositorio: /home/andres/proyectos/live-24-7 · main @ HEAD (ver `git log -1`)
- Alcance: (1) verificar las correcciones de A-001 (informe anterior: no incluido; lista de correcciones en docs/arkitecto/auditorias/A-001/evaluacion.md); (2) cambios nuevos desde 6909689: reproductor `src/components/LivePlayer.tsx` (pasa a @mux/mux-video-react con controles propios), `next.config.ts` (CSP y cabeceras), `src/lib/order.ts` (municipios con nombre común), funciones SQL `allow_submit`, `purge_old_data`, trigger `orders_touch`, revocación de roles públicos.
- Diff: `git diff 6909689..821d044 -- src supabase scripts tests next.config.ts package.json`
- Requisitos: docs/arkitecto/REQUISITOS.md · Decisiones: docs/arkitecto/DECISIONES.md · Arquitectura: docs/arkitecto/ARQUITECTURA.md

## Reglas
Las mismas de A-001 (docs/arkitecto/auditorias/A-001/paquete.md, sección Reglas).

## Pruebas ejecutadas (resultado real)
- `bash scripts/db-local.sh reset` → API local + `check`: anon/authenticated 8/8 denegados.
- `TEST_REST_URL=http://127.0.0.1:55433 npm test` → 26/26 · `npx tsc --noEmit` OK · `npm run build` OK.
- HTTP: pedido 201 / reintento 200; cuerpo 10 KB → 413; XFF rotando → 429 al 4.º; origen ajeno → 403; estado inexistente → aviso; CSV filas totales = exportadas.
- Navegador 360 px: video, tienda, pedido desde Cali; 0 violaciones CSP.

## Limitaciones
- Sin Supabase real con esquema aplicado; sin Mux con credenciales válidas.
- Auditor de la misma familia de modelo → independencia limitada.

## Se solicita
Hallazgos nuevos o correcciones insuficientes, por severidad, con archivo:línea y evidencia. No modifiques el repositorio.

## Ampliación (relanzamiento)
- Incluye el editor de campañas: `src/app/admin/campanas/**`, `src/app/api/admin/campanas/route.ts`, `src/components/CampaignEditor.tsx`, `src/lib/campaignDraft.ts`, `src/server/adminGuard.ts`, migración `20261011000001_editor.sql` (función `save_campaign`).
- Ya corregido tras el intento anterior: privilegios por defecto de funciones/secuencias futuras (`db-local.sh check` 14/14).
- Pruebas: `TEST_REST_URL=http://127.0.0.1:55433 npm test` → 32/32.
