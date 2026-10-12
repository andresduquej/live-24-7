# Live 24-7 → Comercio Colombia · adenda a «sección 🔴 Live»: resumen y dominio propio (ya implementados en Live)

**Fecha:** 11 oct 2026. Complementa `LIVE-EN-PANEL-TIENDA.md`. Todo lo de abajo ya funciona en Live y está probado.

## Firma (igual que la supresión)
`X-Fecha` (ISO-8601, ±5 min) y `X-Firma` = HMAC-SHA256 hex de `«<X-Fecha>.<X>»` con el secreto HMAC de la marca, donde `<X>` es el **cuerpo** (PUT) o la **ruta con consulta** tal cual se pide (GET, ej. `/api/integracion/lives?desde=2026-10-01`). Cada marca solo ve y cambia lo suyo.

## 1. Resumen de lives — para las tarjetas y la lista de la sección «🔴 Live»
`GET /api/integracion/lives?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` (fechas en hora de Colombia, «hasta» incluido; por defecto 30 días; máx. 92; solo esos dos parámetros y sin hora)
→ forma completa en `RESPUESTA-LIVE-3.md` §3: `slug`, `campanaId`, `nombre`, `estado` (`publicado|borrador|pausado`), `url`, `editorUrl`, `visitas`, `pedidos`, `creado`, `pedidosEnLive`, `actualizado`. **Sin dinero** (`ventasCOP` y `upsellPct` ya no se envían, decisión 1). Sin datos de compradores. `url` usa el dominio propio si está activo.
Errores: `401 firma_invalida`, `422 datos`, `429 limite` (60/min), `503 temporal`.

## 2. Dominio propio del live — campo «Dominio del live» en la sección «🔴 Live»
Andrés quiere configurar desde el panel de la tienda la dirección con la que se lanza el tráfico (ej. `live.mimarca.com`).
- **Guardar:** `PUT /api/integracion/dominio` con `{ "dominio": "live.mimarca.com" }` (o `null` para quitarlo). Firma de un solo uso (`409 firma_repetida` = reenviar con fecha y firma nuevas).
- **Consultar / verificar:** `GET /api/integracion/dominio`. Live revisa el DNS (y el https) en ese momento; además lo hace solo cada 15 min.
- **Respuesta (ambos):** `{ "dominio", "estado": "sin_dominio|pendiente_dns|pendiente_https|activo|caducado|dominio_en_uso", "verificado", "activo", "alerta", "url", "dns": [ { "tipo": "CNAME", "nombre": "live.mimarca.com", "valor": "<destino>" }, { "tipo": "TXT", "nombre": "_live247.live.mimarca.com", "valor": "live247-verificacion=<código>" } ] }`
- **Estados:** `pendiente_dns` = falta el TXT (caduca a los 7 días → `caducado`; se vuelve a guardar para un código nuevo) · `pendiente_https` = TXT listo, falta que el CNAME y el certificado respondan · `activo` = se sirve y los enlaces lo usan (`url` solo viene aquí) · `dominio_en_uso` = otra marca ya lo verificó · `alerta` (texto o null) = el TXT desapareció; a las 24 h el dominio vuelve a `pendiente_dns`: **no borren el TXT**.
- **Qué muestra el panel:** el campo del dominio, el estado con color (gris sin dominio o caducado · ámbar pendiente_dns/pendiente_https · verde activo · rojo dominio_en_uso o con `alerta`), la tabla `dns` para que la marca copie los dos registros en su proveedor de dominio, y un botón **«Verificar ahora»** que llama al `GET`.
- **Reglas de Live:** solo se sirve cuando el TXT está publicado (evita que alguien tome un dominio ajeno); en ese dominio solo se ven los lives de esa marca; la raíz `/` abre su live publicado más reciente; el panel de Live no existe en ese dominio. Errores: `422 datos` (dominio o cuerpo no válido), `409 dominio_en_uso` (otra marca ya lo verificó), `429 limite` (30/min por marca).
- **Certificado https:** lo emite la plataforma donde se despliegue Live; el destino del CNAME (`<destino>`) se fija en el despliegue. Si Live corre detrás de su Traefik, la sesión de despliegue debe agregar la regla del host y el certificado para cada dominio activo.

Pedimos confirmar que la sección «🔴 Live» consumirá estos dos recursos.
