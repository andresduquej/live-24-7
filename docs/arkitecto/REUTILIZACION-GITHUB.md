# Búsqueda de código reutilizable en GitHub

Consultado: 2026-10-09 vía API de GitHub. Búsquedas: shoppable video, live shopping, simulive, evergreen webinar, video commerce, livestream shopping, webinar replay, tiktok live clone, scheduled comments.

## Conclusión

No existe un repositorio abierto que haga Live 24-7 completo con licencia reutilizable. Se construye ensamblando piezas con licencia permisiva.

## Productos parecidos (solo referencia)

| Repositorio | Qué hace | Licencia | Uso posible |
|---|---|---|---|
| bensblueprints/platform | Webinar "evergreen": video pregrabado como sesión programada, chat sembrado, ofertas, panel. TS. ★0, último push 2026-07-31 | **Ninguna** | Solo estudiar ideas. Sin licencia no se puede copiar código. Usa reloj del servidor y contador simulado (choca con D-10). |
| Bamson-dev/Liventra | Webinar automatizado: subir video, chat temporizado, ofertas emergentes, analítica real. Supabase. ★0 | **Ninguna** | Solo estudiar ideas. |
| kukuhtw/livestreamshop_rust | Live shopping en directo con chat y carrito. Rust. ★6, 2025-09 | Apache-2.0 | Poco útil: es transmisión en directo, no repetición. |
| Halil-KAPLAN/Fake-Tiktok-Javascript | Mensajes y regalos aleatorios sobre video estilo TikTok. ★24 | **Ninguna** | Referencia visual. |

## Piezas reutilizables (licencia permisiva)

| Pieza | Repositorio | Licencia | Para qué |
|---|---|---|---|
| Reproductor | vidstack/player ★3.688 | MIT | ⛔ Deprecado (solo seguridad hasta 2028). Ver SEGURIDAD-REPRODUCTOR.md |
| Reproductor Mux | muxinc/elements ★364, activo | MIT | Si se elige Mux; incluye analítica de reproducción |
| Comercio | medusajs/medusa ★36.682 | revisar | Descartado para el piloto: excesivo para una landing de un producto |

## Pendiente

- Si se quiere usar código de bensblueprints/platform o Liventra, pedir licencia al autor.
