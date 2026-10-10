# Estado

Actualizado: 2026-10-10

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
