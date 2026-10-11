# Revisión de seguridad: reproductor de video

Fecha: 2026-10-09. Instalación aislada en carpeta temporal con `--ignore-scripts` (no se ejecutó código de los paquetes).

## Hallazgo previo

Vidstack (`vidstack`, `@vidstack/react` 1.15.7) está **deprecado** en npm: solo parches de seguridad hasta enero 2028; sus autores migraron a Video.js 10. **Descartado.**

## Resultados

| Revisión | Mux Player (`@mux/mux-player-react` 3.14.0) | Video.js 10 (`@videojs/react` 10.0.1) |
|---|---|---|
| Licencia | MIT (dependencias MIT/BSD/Apache) | Apache-2.0 |
| Paquetes totales (con React) | 22 | 12 |
| Vulnerabilidades conocidas (`npm audit`) | 0 | 0 |
| Firmas del registro npm verificadas | 22/22 | 12/12 |
| Procedencia verificada (attestations) | 14 | 10 |
| Scripts de instalación | Ninguno que se ejecute al instalar (hls.js tiene `prepare: husky`, solo para desarrollo) | Ninguno |
| `child_process`, `eval`, robo de cookies, carteras cripto | No encontrado | No encontrado |
| `new Function` | 1, en mux-embed: patrón estándar para obtener `globalThis` | No |
| Base64 largo | Imágenes PNG/GIF de los temas `player.style` | No |
| Rastreo | **Mux Data**: envía métricas de reproducción a `litix.io` y usa cookie. Se puede desactivar (`disableTracking`, `disableCookies`) | Ninguno |
| Madurez | Publicado desde 2022, mantenido por Mux | Versión 10 estable desde 2026-10-01 |
| Funciona con | Pensado para Mux | Cualquier proveedor HLS (Mux, Bunny, Cloudflare) |

## Conclusión

- No se encontró código malicioso en ninguno. Revisión heurística sobre código minificado + firmas y procedencia: reduce el riesgo, no lo elimina.
- Mux Data mide tiempo de arranque y pausas, que es justo la métrica de D-23; si se usa, requiere aviso de cookies/privacidad. Si no, se desactiva.
- Control obligatorio al instalar: versiones exactas fijadas, lockfile, `npm ci --ignore-scripts`, `npm audit` + `npm audit signatures` en cada actualización.

## Actualización 2026-10-10: `@mux/mux-video-react` 0.31.5

- Licencia MIT; mismos mantenedores de Mux. Dependencias: `@mux/playback-core`, `hls.js`, `mux-embed`, `prop-types`, ya revisadas arriba.
- Sin scripts de instalación; sin `child_process`, `eval`, `new Function`, cookies, `localStorage` ni URLs en su código.
- En el proyecto: `npm audit` 0 vulnerabilidades; 48/48 firmas verificadas.
- `@mux/mux-player-react` desinstalado.
