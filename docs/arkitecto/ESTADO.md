# Estado

Actualizado: 2026-10-09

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
