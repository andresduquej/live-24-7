# Auditoría A-008 — informe final

Repositorio: ~/proyectos/live-24-7 · diff `7c3e2e1..22a1f4c` · base de pruebas propia `live247a8` (PostgREST 127.0.0.1:55463).

## Línea base comprobada
- `DB_NAME=live247a8 bash scripts/db-local.sh check` → 24/24 denegados.
- `npm test` contra live247a8 → 56/56.
- `npx tsc --noEmit` → OK.
- Migración: up ×2 (idempotente) → down → up: OK. La función `save_campaign` del `.down` es idéntica a la de `20261011000001_editor.sql` (diff vacío salvo `create or replace`).

## Hallazgos

### H-01 · MEDIO · /api/avisos aplica el límite por IP después de consultar la base y validar
- `src/app/api/avisos/route.ts:23-31`. La consulta `getPublishedCampaign` (línea 23) y la validación (26-27) se hacen antes de `allowSubmit` (línea 29). `src/app/api/solicitudes/route.ts:22` hace lo contrario: primero el límite.
- Efecto: cualquiera puede lanzar consultas ilimitadas a PostgREST (slug de 80 caracteres, campaña con joins) y sondear slugs o respuestas 404/422 sin consumir cupo. Solo las peticiones válidas cuentan.
- Corrección: mover `allowSubmit("lead:"+hashIp(...))` justo después de parsear el cuerpo, igual que en `solicitudes`.

### H-02 · BAJO · Desajuste de longitud del texto de autorización entre la app y la base: el formulario «Avísame» deja de funcionar
- `src/lib/experience.ts:107` mide `length >= 10` en unidades UTF-16; `supabase/migrations/20261011000004_live_experience.sql:24` exige `length(consent_text) between 10 and 600` en caracteres.
- Evidencia: `normalizeExperience({end:{notify:{consent:"🙂🙂🙂🙂🙂"}}})` conserva el texto (JS length 10), pero `insert into leads(... consent_text) values (..., '🙂🙂🙂🙂🙂')` → `ERROR: violates check constraint "leads_consent_text_check"`. Todas las altas de esa campaña devolverían 503.
- El mínimo de 10 tampoco asegura un texto con sentido: `"Acepto\u200b\u200b\u200b\u200b"` se acepta.
- Corrección: medir con `[...s].length` (puntos de código) en JS, exigir un mínimo razonable (p. ej. 40) y validarlo en el editor (`validateExperience`) para avisar al operador en vez de sustituirlo en silencio.
- **(H-01)** Evidencia ampliada (servidor `next dev` en copia de trabajo apuntando a live247a8): 40 POST sin autorización → 40×422 y 40 POST con slug inexistente → 40×404, sin un solo 429; luego aún entraron 9 altas válidas antes del primer 429.

### H-03 · MEDIO · El live se cae por completo si el navegador bloquea localStorage (regresión nueva)
- `src/components/LivePlayer.tsx:126`: `localStorage.getItem(...)` fuera del `try` (solo `setItem`, línea 130, está protegido). En 7c3e2e1 no había ningún uso de localStorage en `src/`.
- Evidencia: en Chrome, con `localStorage` lanzando `SecurityError` (comportamiento real con «bloquear todas las cookies»/datos de sitio, algunos modos privados y webviews), `/v/demo-bebes` muestra «This page couldn't load»: sin video, sin botón, sin formulario. Se pierde todo el embudo.
- Corrección: envolver la lectura en `try { … } catch { n = randomNumber(); }` (o un helper `safeStorage`), y añadir un `error.tsx` en `src/app/v/[slug]/` para que un fallo de la experiencia no tumbe la página.

### H-04 · MEDIO · `frame-src https:` se abrió para todo el sitio y el iframe de la hoja no lleva `sandbox`
- `next.config.ts:14-15` aplica la CSP a `/:path*`: también `/admin/*` acepta ahora iframes de cualquier origen https (comprobado: `curl -I /admin/login` → `frame-src https://www.youtube-nocookie.com https://www.youtube.com https:`).
- `src/components/LivePlayer.tsx:318`: `<iframe src={sheet.url}>` sin `sandbox`. La página enmarcada (externa, configurada en la campaña, y que puede cambiar de dueño o ser comprometida) puede navegar la ventana principal tras un toque del usuario (reemplazar el live por una página de pago falsa), abrir ventanas emergentes y pedir permisos no bloqueados por `Permissions-Policy`.
- `safeUrl` acepta cualquier host https, incluidas IP (`https://127.0.0.1/x`) y punycode (`https://xn--pypal-4ve.com/`).
- Corrección: CSP por ruta (`frame-src https:` solo en `/v/:slug`; en el resto, solo YouTube) o, mejor, cabecera generada con los orígenes exactos de las URL de la campaña. Añadir `sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"` (sin `allow-top-navigation`) y `allow=""` al iframe.

### H-05 · BAJO · Enter en el paso 1 del formulario por pasos envía el formulario y deja errores invisibles
- `src/components/OrderForm.tsx` (fieldsets con `hidden`; el `submit` está en el paso 2 y `submit()` solo vuelve al paso 1 si fallan nombre/teléfono).
- Evidencia (navegador sobre la copia local): con nombre y celular válidos, Enter en «Número de celular» → sigue «Paso 1 de 2», errores «Elige el departamento» / «Indica la dirección» creados pero 0 visibles. El usuario no recibe respuesta.
- Corrección: en `submit`, si `steps && step === 1`, llamar a `next()` y salir; o pasar a paso 2 cuando los errores sean solo de ese paso.

### H-06 · BAJO · Contactos sin deduplicar ni verificar: la base de remarketing admite números/correos de terceros y repetidos
- `supabase/migrations/20261011000004_live_experience.sql:17-27` (solo `request_id` es único) y `src/app/api/avisos/route.ts`.
- Evidencia: el mismo `573001234567` quedó 9 veces en `leads` desde una IP en segundos; también entró `=hyperlink("http://evil.co")@x.co` (correo válido para la regex). Cualquiera puede inscribir el WhatsApp de otra persona «con autorización».
- Riesgo Ley 1581: la tienda escribirá a quien no autorizó; la prueba de autorización (Decreto 1377 art. 7-8) es débil.
- Corrección: índice único parcial por `(brand_id, whatsapp)` y `(brand_id, lower(email))` con `on conflict do nothing`; doble confirmación (primer mensaje con enlace de confirmación o baja) antes de usarlo para remarketing.

### H-07 · BAJO · Caracteres de control bidireccional pasan la normalización (texto de autorización y etiquetas)
- `src/lib/experience.ts:57`: `CONTROL` no incluye U+200B–U+200F, U+202A–U+202E ni U+2066–U+2069. La restricción `consent_text !~ '[[:cntrl:]]'` tampoco los detecta.
- Evidencia: experiencia en BD con `consent:"\u202eotua\u0007 xxxxxxxxxxx"` → la página pública sirve `‮otua  xxxxxxxxxxx` (U+0007 sustituido, U+202E intacto). El texto mostrado se ve distinto del guardado, lo que debilita el «texto exacto aceptado».
- Corrección: ampliar la clase a `[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]` y replicarla en el CHECK de `leads.consent_text`.

### H-08 · BAJO · URL de más de 500 caracteres se trunca en silencio
- `src/lib/experience.ts:73` (`.slice(0, 500)`) y `validateExperience` (línea 117-125), que no avisa.
- Evidencia: URL de 820 caracteres → `safeUrl` devuelve 500 caracteres y `validateExperience` → `{}`. Se guarda un enlace roto sin aviso.
- Corrección: si `u.toString().length > 500`, devolver "" y que `validateExperience` muestre «Enlace demasiado largo».

### H-09 · INFORMATIVO · Privilegios de `service_role` sobre `leads` más amplios de lo declarado
- `supabase/migrations/20261011000004_live_experience.sql:115` concede `select, insert`, pero los privilegios por defecto de Supabase (simulados en `db-local.sh`) ya le dan ALL. Evidencia: `information_schema.role_table_grants` → service_role DELETE/INSERT/REFERENCES/SELECT/TRIGGER/TRUNCATE/UPDATE. No es un fallo (service_role es la clave del servidor), pero la línea no limita nada.
- Corrección: `revoke all on leads from service_role;` antes del `grant`, si la intención es mínimo privilegio (y luego añadir `delete` cuando se implemente P-29).

### H-10 · INFORMATIVO · Sin conservación ni borrado de contactos (ya en P-29)
- `purge_old_data()` no toca `leads`; sin `delete` en la app no hay forma de atender «Puedo pedir que me borren» que promete `DEFAULT_CONSENT` (`src/lib/experience.ts:33-34`). Registrado en PENDIENTES P-29; debe resolverse antes de captar contactos reales.

### H-11 · INFORMATIVO · `.down` destruye datos personales sin respaldo automático
- `supabase/migrations/20261011000004_live_experience.down.sql:74` `drop table if exists leads`. Está advertido en el encabezado; comprobado up→down→up sin errores. Sugerencia: `create table leads_backup_<fecha> as table leads` o abortar si hay filas.

## Comprobado sin hallazgos
- Autorización: el texto guardado sale de la campaña; un `consentText:"FALSO"` en el cuerpo se ignora (consultado en `leads`). Sin `consent:true` → 422. Idempotencia por `requestId`: 201 y luego 200.
- Roles públicos: `check` 24/24, incluidos `select`/`insert` en `leads`; RLS activado.
- Normalización en lectura: experiencia escrita directamente en la BD con `javascript:`, `data:`, `<img onerror>` y `</script>` → URL vacías, CTA con «url» vacía vuelve a formulario, textos escapados por React y en el payload RSC (`\u003c`).
- CSV: `csvCell` antepone `'` a `= + - @ \t \r` (probado `=1+1@x.co`, `-2+3@x.co`, `@SUM(1)`). Los campos públicos (correo y WhatsApp) no pueden empezar con espacio. Exige sesión de admin y `no-store`.
- `save_campaign` del `.down` es idéntica a la original; `create or replace` conserva los permisos.

## Resumen
| Severidad | Nº | Hallazgos |
|---|---|---|
| Crítico | 0 | — |
| Alto | 0 | — |
| Medio | 3 | H-01 límite por IP tardío en /api/avisos · H-03 caída del live sin localStorage · H-04 `frame-src https:` global + iframe sin sandbox |
| Bajo | 5 | H-02 longitud de la autorización JS≠BD · H-05 Enter en el paso 1 · H-06 contactos duplicados/de terceros · H-07 caracteres bidi · H-08 URL truncada |
| Informativo | 3 | H-09 grants de service_role · H-10 conservación/borrado (P-29) · H-11 `.down` borra leads |

Recomendación: corregir H-01, H-03 y H-04 antes de publicar. H-06 y H-10 deben quedar resueltos antes de captar contactos reales (Ley 1581).
Limpieza: base live247a8 detenida, red eliminada, copia de trabajo borrada. Repositorio sin cambios (`git status` limpio). No se tocó live247 ni 100.66.75.77:3247.
