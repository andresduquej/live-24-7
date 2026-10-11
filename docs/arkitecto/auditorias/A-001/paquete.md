# Auditoría A-001 · Live 24-7

- Repositorio: /home/andres/proyectos/live-24-7 · rama main @ 6909689
- Alcance: todo el código de aplicación (src/, supabase/, scripts/, tests/, next.config.ts). Nivel: datos + seguridad (pedidos, panel de operador, credenciales).
- Diff de referencia: `git diff 3fe0da1..6909689 -- src supabase scripts tests`

## Requisitos y criterios
- docs/arkitecto/REQUISITOS.md (A1–A7) y docs/arkitecto/DECISIONES.md (D-01..D-24).

## Reglas
- Secretos solo fuera del repo (~/.config/live247/), nunca en código ni logs.
- Autorización en servidor; sin datos internos en errores; protección contra inyección, XSS, CSRF, control de acceso roto.
- Precio y producto del pedido los decide el servidor. Pedidos idempotentes. RLS activado sin políticas públicas; el navegador nunca usa la secret key.
- Borrado lógico; validación en el límite y en el núcleo.

## Pruebas ejecutadas (resultado real)
- `bash scripts/db-local.sh up` → Postgres 17 + PostgREST 14.12 local.
- `TEST_REST_URL=http://127.0.0.1:55433 npm test` → 16/16 (antes de añadir 1 prueba más; luego `npm test` sin BD: 13 pass, 4 omitidas).
- `npx tsc --noEmit` → OK · `npm run build` → OK.
- HTTP manual: pedido 201, reintento 200 mismo código, precio enviado por cliente ignorado (99900 en BD), CSRF login/estado → 403, CSV sin sesión → 401.

## Limitaciones
- No probado contra Supabase real (esquema no aplicado). Mux sin credenciales válidas: scripts/subir-video.mjs no ejecutado.
- Auditor: misma familia de modelo que la implementación, sesión nueva sin historial → independencia limitada.

## Se solicita
Hallazgos clasificados por severidad (crítico/alto/medio/bajo) con archivo:línea y evidencia. Ejecuta comandos para comprobar. No modifiques archivos del repositorio.
