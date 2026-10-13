# Estado

Actualizado: 2026-10-12 (10:10) · `main` · en GitHub (privado `andresduquej/live-24-7`, D-74) · 180/180 pruebas (base aislada, D-53) · build OK

### 12 oct 09:40 · 174/174 → 10:10 · 180/180 → 11:30
| Pieza | Estado | Evidencia |
|---|---|---|
| A-021 (Codex) | ✅ evaluada: 6/6 corregidos (D-78, migración 24 y 23 detenida ante códigos viejos), memoria sin cambio · ⏳ A-022 | `auditorias/A-021/evaluacion.md` |
| A-020 (Codex) | ✅ evaluada: A20-02, -03, -05 corregidos (D-77, migración 23); -01 residual (P-54); -04 → P-55; -06 rechazado · ⏳ A-021 | `auditorias/A-020/evaluacion.md`; 6 pruebas nuevas; HTTP 41/41 |
| Base real (P-15) | ⏳ `esquema-completo.sql` regenerado con 24 migraciones y probado (`scripts/esquema-real.sh`); Supabase real sigue vacío | GUIA-ACTIVAR-BD.md |
| Push a GitHub (D-74) | ✅ `main` sin forzar | `git ls-remote origin` = `HEAD` |
| A-019 (Codex) | ✅ evaluada y corregida: 5/5 aceptados (A19-03 en parte → D-73, P-54), migración 22 · ⏳ A-020 | `auditorias/A-019/evaluacion.md`; 9 pruebas nuevas; HTTP a17 5/5, t3 14/14, p29 13/13 |
| Hostinger (P-53) | ✅ viable · D-75/D-76: rama `produccion` creada (`8eac23a`), `live24-7.andresduquelabs.com`, dominios de marca aplazados · ⏳ base real: esquema listo y probado, falta correrlo (P-15) | P-53 · P-15 · `scratch/hostinger-sim` |

### Mañana 12 oct · 165/165
| Pieza | Estado | Evidencia |
|---|---|---|
| A-015c corregida (A15-01 permiso ligado a la cookie `lv_o`; A15-02 confirmación del acceso; A15-03 IPv6) | ✅ auditada en A-016 | `auditorias/A-015/evaluacion.md` |
| D-65 RESPUESTA-5 de la tienda (formulario SSO suyo, GET firmados sin método, resumen con `pedidos`/`creado`, N2 `upsell.disponible`) | ✅ sin hallazgos en A-016 | `scratch/r5-http.mts` 5/5 |
| D-66 confirmación del acceso desde la tienda | ✅ | `scratch/sso-http.mts` 25/25; navegador (Chrome) |
| D-67 supresión pedida a Live → tienda (`/admin/supresion`, migración 18) | ✅ contra el simulador · ⏳ A-017 | `tests/t3.test.ts` 5/5; `scratch/t3-http.mts` 14/14 |
| A-016 (Codex) | ✅ evaluada y corregida (A16-01, -02 en parte, -03; -04 → P-49) | `auditorias/A-016/evaluacion.md` |
| D-68 supresión por correo (P-29, migración 19) | ✅ · ⏳ auditoría (A-018) | `tests/t3.test.ts`; `scratch/p29-http.mts` 13/13 |
| A-017 (Codex) | ✅ evaluada y corregida: 7/7 aceptados (A17-01 en parte: los campos extra se ignoran), migración 20 | `auditorias/A-017/evaluacion.md`; `scratch/a17-http.mts` 5/5, `t3-http` 14/14, `sso-http` 25/25 |
| RESPUESTA-6 de la tienda | ✅ leída: la tienda adopta `f40a5e6`, retira el defecto de D-66 y propone una regla de formato (P-51). `ssoPage` → `same-origin` | `RESPUESTA-LIVE-4.md` (por pegar) · RESPUESTA-LIVE-3 vuelve a `dd477ef` (D-70) |
| P-35 texto de autorización del pedido nombra WhatsApp | ✅ campañas nuevas | `tests/experience.test.ts` |
| P-20 revocación de sesiones | ✅ cerrado (ya hecho por P-23 y A16-01) | — |
| P-49 zonas de la tienda visibles en el editor (solo lectura) | ✅ · ⏳ auditoría (A-019) | `tests/n1n2.test.ts` 2 nuevas; `scratch/p49-http.mts` 5/5; Chrome |
| A-018 (Codex) | ✅ evaluada y corregida: 5/5 aceptados (D-71, migración 21) · ⏳ A-019 | `auditorias/A-018/evaluacion.md`; 9 pruebas nuevas (7 en `a018.integration.test.ts`, 2 en `t3.test.ts`); HTTP `a18-http` 5/5, `a18-envio-http` 4/4 |
| RESPUESTA-LIVE-3 | ✅ reescrita: responde a RESPUESTA-4 y RESPUESTA-5 · ⏳ Andrés la lee y la pega | `docs/integracion/RESPUESTA-LIVE-3.md` |
| Entorno | `scratch/arrancar-todo.sh` arranca también el simulador con HMAC (`restart-sim.sh`) | — |

**Para Andrés:** copiar el secreto de `~/.config/live247/tienda-sso.env` al `.env` de la tienda como `LIVE_SSO_SECRETO` (P-50) · confirmar el plan de Hostinger (P-53/P-10) · P-38 Botcake (ID del flujo y token) · P-39/P-46 textos de privacidad · pegar **RESPUESTA-LIVE-4**. Decididos el 12 oct (D-72): D-65 y la regla de formatos, P-48 (tomar el pedido), P-42 (no verificar por ahora) y P-22 (Hostinger).

| Área | Estado |
|---|---|
| Live (video, chat simulado, espectadores, corazones, sin pausa/zoom, WhatsApp) | ✅ D-32..D-35, D-47, D-51 |
| Vitrina: tarjeta del producto, fotos, cuenta regresiva configurable (reinicia / sube el precio con permiso firmado) | ✅ D-56, D-60 · D-60 sin auditar |
| Checkout (pasos/compacto, plantillas, packs, tallas, upsell, zonas de envío, envío gratis) | ✅ D-42..D-46, D-54, D-55 · A-012 y A-013 corregidas |
| Integración Live → tienda + resumen `GET /api/integracion/lives` | ✅ contra simulador · A-010 corregida · D-58 |
| Dominio propio por marca (`/api/integracion/dominio`, TXT → https → activo, aislamiento por host) | ✅ D-59, D-61 · A-014 corregida · ⏳ A-015 |
| Chat → panel + seguimiento Botcake | ✅ simulado · A-011 corregida · ⛔ Botcake real (P-38) |
| Tienda (Comercio Colombia) | ⏳ Andrés le pegó RESPUESTA-LIVE-2, LIVE-EN-PANEL-TIENDA y la adenda -2; esperando respuesta (N1 zonas, N2 catálogo upsell, sección 🔴 Live) |
| Despliegue | ⛔ Supabase real sin migraciones 3–16 (P-15) · Vercel/Traefik sin decidir (P-22) · Mux 401 · Dropi 401 |

### A-014 corregida (D-61) · 120/120
- 12 de 13 resueltos, A14-13 aceptado. Evidencia en auditorias/A-014/evaluacion.md. Adenda de la tienda actualizada (estados nuevos).
- ⏳ Siguiente: auditoría A-015 (D-60 cuenta regresiva + correcciones A-014).

### RESPUESTA-4 de la tienda atendida (D-62) · 123/123
- ✅ Resumen v2 (sin dinero, visitas reales, pedidos que quedaron en Live), firma A3, A5, receptor SSO A8 con sesión de editor por marca. Probado por HTTP y en navegador desde otro sitio.
- ⏳ `docs/integracion/RESPUESTA-LIVE-3.md` para que Andrés la pegue a la tienda. ⏳ `LIVE_SSO_SECRETO` real: lo genera Andrés en ambos `.env`.
- ⏳ Auditoría A-015 (D-60 + D-61) en curso; D-62 (SSO) entra en la siguiente.

### Noche 11 oct (tarde) · 127/127
- ✅ D-63 N1 zonas de la tienda + N2 «Importar de la tienda» (probado en el editor con el simulador: importa la camiseta con 6 tallas, recargos XXL/XXXL, SKU, packs y upsell; avisa «Agotado XXXL · Mandarina»).
- ✅ D-64 base local persistente. Hubo un reinicio del equipo (~21:32) que borró las bases efímeras y cortó las auditorías. Recuperación: `scratch/arrancar-todo.sh` + `scratch/seed-yt.sh` + `scratch/seed-demo.sh`.
- ⏳ A-015c (Codex, solo lectura) TERMINADA: `auditorias/A-015/informe-codex.md` — A15-01 Alto (permiso de precio no ligado al visitante), A15-02 Bajo (login CSRF del SSO: falta pantalla de confirmación), A15-03 Bajo (Teredo 2001:0000::/32 expandido). **Sin corregir aún.** D-63 queda para A-016.

**Decisiones de Andrés pendientes:** precio del collar (P-44, se resuelve con N2) · doble opt-in WhatsApp (P-42) · retención del chat 180 días y aviso de privacidad (P-39, P-46) · Botcake: ID de flujo, página y token (P-38) · dónde se aloja Live (P-22).

---|---|
| Live (video YouTube/Mux, chat simulado, espectadores 120–480, corazones, doble toque, sin pausa ni zoom, botón WhatsApp) | ✅ D-32..D-35, D-47, D-51 |
| Checkout contra entrega (por pasos / compacto, 5 plantillas, packs, tallas con recargo, upsell 1 clic, gracias en ventana) | ✅ D-42..D-46 · flujo «compacto» y plantillas ≠ Live sin ver en navegador |
| Envío incluido en el live · zonas de envío por campaña | ✅ D-54, D-55 (San Andrés y Leticia apagados en `yt-andres` como prueba) |
| Píxeles + API de servidor (Meta, TikTok, GA4) | ✅ código · ⏳ sin probar con cuentas reales |
| Panel (pedidos, campañas, métricas, chat) | ✅ código · ⏳ no revisado en pantalla (contraseña no está en el baúl) |
| Integración Live → tienda (outbox, firma, supresión, guía de vuelta) | ✅ contra simulador · A-010 corregida · ⏳ tienda real (T1..T4) |
| Chat → panel + seguimiento Botcake | ✅ con Botcake simulado · A-011 corregida · ⛔ Botcake real (P-38) |
| Respuesta a la tienda | ✅ RESPUESTA-LIVE-2 enviada por Andrés · ⏳ confirmar N1 zonas / N2 catálogo de upsell (P-45) |
| Despliegue | ⛔ Supabase real sin migraciones 3–12 (P-15) · Vercel sin autorizar (P-22) · Mux 401 · Dropi 401 |

**Decisiones de Andrés pendientes:** precio del collar $12.900 vs $25.000 (P-44, desaparece si la tienda acepta N2) · doble opt-in por WhatsApp (P-42) · retención del chat 180 días y aviso de privacidad (P-39) · Botcake: ID de flujo, página y token (P-38).

---

## Histórico (2026-10-10)

| Área | Estado |
|---|---|
| Antecedentes | ✅ Recuperados en docs/antecedentes/ (12 archivos) |
| Decisiones de negocio | ✅ 24 registradas (DECISIONES.md) |
| Requisitos v1 | ✅ Aprobados (D-21) |
| Video | ✅ Mux + Mux Player (D-24); revisión de seguridad hecha; fluidez real sin medir |
| Arquitectura / stack | ⏳ Por proponer |
| Dropi | ⛔ En pausa: 401 Access denied (P-01) |
| Código | 🔄 Prototipo 1: reproductor + comentarios + fin + tienda + formulario. Pedidos NO se guardan |

## Prototipo 1 — verificado 2026-10-09

- `npm test`: 4/4 · `tsc`: sin errores · `next build`: OK · `npm audit`: 0 vulnerabilidades · firmas: 47/47.
- Navegador móvil emulado (390 px): video arranca silenciado; comentarios siguen el reloj del reproductor (salto a 3 s → 1 comentario); al terminar aparece aviso + Repetir + Visitar tienda; Repetir vuelve a reproducir; formulario rechaza datos inválidos y acepta válidos; enlace de WhatsApp con resumen.
- Sin desborde horizontal a 320 y 360 px.
- Video de prueba: stream público de Mux (horizontal), no un live real. Arranque observado ~3,3 s en red local de escritorio: NO es medición móvil.

## Hechos verificados

- API de integraciones de Dropi documenta: cotizar envío, listar transportadoras, crear/consultar órdenes, productos, bodegas (consultado 2026-10-09).
- Cloudflare Stream: USD 5/mes por cada 1.000 min almacenados + USD 1 por cada 1.000 min entregados (consultado 2026-10-09). El dossier tenía "USD 50 de base": desactualizado.
- Token Dropi guardado fuera del repo en ~/.config/live247/dropi.env (permisos 600).

## Prototipo 1.1 — verificado 2026-10-10

- Departamento y municipio como listas oficiales DANE/DIVIPOLA (datos.gov.co, 33 departamentos, 1.122 municipios); el servidor rechaza combinaciones inexistentes.
- Límite de 5 envíos por IP cada 10 min (en memoria). Prueba: 5 respuestas normales y luego 429.
- `npm test` 6/6 · `tsc` OK · `next build` OK · navegador 360 px: Antioquia → 125 municipios, pedido aceptado.

## Credenciales (fuera del repo, ~/.config/live247/, permisos 600) — 2026-10-10

| Servicio | Estado |
|---|---|
| Supabase (oahyvniyugkdqupuqdih, EE. UU. Virginia, Free) | ✅ publishable y secret responden 200 |
| Mux | ⛔ 401: se guardó una Signing Key, no un Access Token |
| Dropi | ⛔ 401 desde IP de casa (P-01) |

## Base de datos

- Esquema propuesto: supabase/migrations/20261010000001_init.sql (6 tablas, RLS sin políticas públicas). **No aplicado**; espera aprobación.

## Noche 2026-10-10 — verificado

| Área | Estado | Evidencia |
|---|---|---|
| Base de datos | ✅ Esquema + reversión + semilla probados en Postgres 17; API con PostgREST 14.12 (local, Docker) | `bash scripts/db-local.sh up`; 4/4 pruebas de integración |
| Pedidos | ✅ Guardados, idempotentes, precio decidido por el servidor | Reintento → mismo código; precio manipulado ignorado |
| Límite de envíos | ✅ Persistente en BD (hash de IP con sal) | Prueba de integración: 3 sí, 4.º no |
| Medición | ✅ 7 eventos con sendBeacon; la BD rechaza tipos inválidos | `events` en BD |
| Panel /admin | ✅ Login, pedidos paginados, cambio de estado, CSV | CSRF 403, sin sesión 401/redirige, CSV sin fórmulas |
| Seguridad web | ✅ CSP, nosniff, frame DENY, no-store en panel | 0 violaciones CSP en video, tienda y panel |
| Arranque de video (laboratorio, 390 px, stream de prueba) | 🔄 4G: 5,6 s → 2,4–3,0 s · 3G rápido: 15 s → 5,9–6,2 s · JS 448 → 353 KB | `scripts/medir-arranque.py` |
| Pruebas | ✅ 13 unitarias + 4 integración · tsc · build | `npm test` |
| Auditoría A-001 | ⏳ En curso (sesión nueva, mismo modelo: independencia limitada) | docs/arkitecto/auditorias/A-001 |

Meta de arranque (< 1,5 s en 4G) **no alcanzada** con el stream de prueba (segmentos de 10 s). Falta medir con un live real en Mux.

## Madrugada 2026-10-11 — verificado

| Área | Estado | Evidencia |
|---|---|---|
| A-001 | ✅ 17 hallazgos corregidos, 4 parciales/decisión de Andrés | auditorias/A-001/evaluacion.md |
| Permisos BD | ✅ anon/authenticated sin acceso, también a objetos futuros | `db-local.sh check` 14/14 |
| Editor de campañas | ✅ Crear/editar marca, producto, video, opciones y comentarios; guardado atómico (función SQL); enlace repetido → aviso | 32/32 pruebas; navegador: campaña creada y visible en /v/ |
| A-002 | ⏳ El primer intento se interrumpió (sin informe); relanzado | auditorias/A-002 |

## Cierre de la noche · main @ bdcfa95
- A-003 y A-004 corregidas (ver evaluaciones). 36/36 pruebas, build 9/9.
- Pendientes de Andrés: esquema en Supabase real, Access Token de Mux, Dropi, live real, P-21, D-29.

## Fase: métricas del panel (2026-10-11)

| Pieza | Estado | Evidencia |
|---|---|---|
| Minutos vistos reales (`watch`: bloques de 30 s + resto al salir; los saltos no suman) | ✅ | prueba WatchMeter; navegador: 54 s reproducidos → 0,9 min |
| `campaign_metrics(desde)`: visitas, reprodujeron, final, tienda, formulario, WhatsApp, minutos, pedidos | ✅ | prueba de integración con embudo conocido |
| Página /admin/metricas (24 h / 7 / 30 / 90 días, total + por campaña) | ✅ | navegador 360 px, sin desborde |
| Migración 20261011000002 + down | ✅ | down → up probado; anon sin EXECUTE |
| Pruebas | ✅ 39/39 | `npm test` con integración |

### Cierre de la fase de métricas · auditorías A-005 y A-006
- ✅ Fase cerrada: 41/41 pruebas, compilación 9/9, recorrido real en Chrome, A-005 (1 alta) y A-006 evaluadas y corregidas.
- Riesgo residual aceptado: inflar métricas sigue siendo posible de forma limitada con muchas IP reales (60 sesiones por IP cada 10 min; minutos con tope de tiempo real).

## YouTube como fuente de video (D-32) · 2026-10-11 · main @ 7789f39
- ✅ Fuente por campaña: Mux, URL HLS o YouTube por ID. Interfaz propia, nada visible de YouTube; inserción verificada al guardar.
- ✅ Probado con el live vertical real EHZFnid4wC4 (campaña `yt-andres`). Andrés lo revisó desde su Mac y lo aprueba con ajustes.
- Acceso de prueba desde el Mac o el iPhone por Tailscale: http://100.66.75.77:3247/v/yt-andres (LOCAL_TEST_MODE=1).
- Próximo: rediseño con referencias de TikTok Shop / Live (pantallazos de Andrés); franjas negras; botón de sonido sobre el cartel; portada en baja resolución; velocidad 4G en el iPhone.

## P-23 cerrado · 2026-10-11
- Límite de login (10 fallos/IP/15 min, 50 global con espera) y revocación de sesiones en la base: migración `20261011000003_admin_security` (+down, idempotente). Falla cerrado si la base no responde.
- Verificado: 15 reservas en paralelo → 10; logout + reinicio del servidor → cookie vieja rechazada (panel 307, CSV 401); bloqueo de login sobrevive al reinicio. `db-local.sh check` 20/20 denegados. Pruebas 46/46.
- YouTube: el video vertical llena la pantalla (sin franjas) en 360, 390 y 412 px.
- Nota: `db-local.sh reset` borra las campañas de prueba; se recrean con `scratch/seed-yt.sh`.


### 13 oct 00:30 · A-022 ronda 1
| Pieza | Estado | Evidencia |
|---|---|---|
| A-022 | 🔄 ronda 2 pendiente de auditoría independiente | `auditorias/A-022/evaluacion.md`; informe r2 en `scratch/audit-a022-r2/informe.md` cuando termine |
| Migración 25 | ✅ aplicada en live247 y live247t con respaldo previo | `20261012000025_a022.sql`; `backup-live247-a022-20261012-1918.dump` (139470 bytes) |
| Pruebas | ✅ 185/185 serializadas; `tsc` 0 errores | `npm test` con `--test-concurrency=1`; `scratch/a022-final.log` |
| Supabase real | ⛔ sin tablas | REST: `brands`, `orders`, `store_outbox` → PGRST205 |
| Producción | ⏳ no movida | `produccion` sigue en `8eac23a`; autorización de Andrés queda condicionada a A-022 auditada y verde |

**Nota:** una corrida concurrente dio 184/185 por HTTP 404 intermitente de PostgREST en A19-03; serializada dio 185/185. `npm test` queda serializado para esta base compartida.
