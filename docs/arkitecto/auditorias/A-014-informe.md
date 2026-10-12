# A-014 · Auditoría independiente — dominio propio del live (D-59) y correcciones A-013

- Alcance: `git diff 1b2d89a f53affa -- . ':(exclude)docs'` (24 archivos, +415/−27). Leídos D-59 (docs/arkitecto/DECISIONES.md:65), docs/integracion/LIVE-EN-PANEL-TIENDA-2.md y docs/arkitecto/auditorias/A-013/evaluacion.md.
- Copia: `git archive f53affa` → scratch/audit-a014/src-f53 (node_modules por enlaces duros; Turbopack rechaza el symlink).
- Base propia: `DB_NAME=live247a14 PG_PORT=55522 REST_PORT=55523 bash scripts/db-local.sh up` → «OK: API local en http://127.0.0.1:55523 / OK: anon/authenticated sin acceso (24/24 denegados…)».
- Pruebas: `TEST_PG_CONTAINER=live247a14-pg TEST_REST_URL=http://127.0.0.1:55523 npm test` → `tests 111 · pass 111 · fail 0`. `next build` sin errores (incluye tsc).
- Servidores propios contra la base propia, sin TIENDA_URL: `next dev` en 127.0.0.1:3914 (APP_ORIGIN=http://127.0.0.1:3914, TRUSTED_PROXY=nginx) y `next start` (build de producción) en 127.0.0.1:3915 (+ IP_HASH_SALT de prueba). Secretos HMAC de prueba generados localmente en `a14.env` (no impresos). Panel (ADMIN_*) sin configurar.
- Ayudantes: `req.py` (firma PUT/GET), `orders.py`/`race2.py` (solicitudes), `cache-probe.ts` (caché de dominios).
- Dominios de prueba asignados por SQL en MI base: marca «Audit b04c» → `live.marca-a.example` (verificado, live `aud-656e1e1e`); «Audit ad95» → `live.marca-b.example` (verificado, live `aud-25b5d075`); «Audit 89dc» → `pendiente.marca.invalid` (sin verificar).

## Resumen

| # | Sev. | Tema |
|---|---|---|
| A14-01 | Medio | Un registro SIN verificar bloquea el dominio al dueño real (indefinidamente); un dominio verificado nunca se vuelve a comprobar |
| A14-02 | Medio | Host desconocido / pendiente / retirado / base caída = «dominio principal»: todos los lives de todas las marcas y `/admin/login` |
| A14-03 | Medio | «activo» y enlaces con el dominio apenas aparece el TXT, sin comprobar CNAME ni certificado |
| A14-04 | Bajo | `clearDomainCache()` de la ruta no limpia la caché de las páginas: quitar/cambiar dominio tarda hasta 60 s (probado en build de producción) |
| A14-05 | Bajo | Caché de hosts sin límite y una consulta a la base por cada Host distinto |
| A14-06 | Bajo | Carrera del reintento: dos envíos simultáneos con datos distintos → el segundo recibe 200 con el código del primero (regresión de A12-03 en la carrera) |
| A14-07 | Bajo | `X-Forwarded-Host` aceptado con cualquier TRUSTED_PROXY y se usa el PRIMER valor |
| A14-08 | Bajo | HSTS `includeSubDomains` también en dominios de marca (riesgo si la marca usa su dominio raíz) |
| A14-09 | Bajo | `/api/admin/*` sigue existiendo en dominios de marca (solo `/admin` páginas devuelve 404) |
| A14-10 | Bajo | `PUT` con cuerpo JSON `null` → 503 «temporal» (y gasta la firma) en vez de 422 |
| A14-11 | Info | IDN: Unicode rechazado (hay que mandar punycode) y TLD punycode rechazado |
| A14-12 | Info | DNS en línea en el GET y límite 30/min por IP compartido por todas las marcas de la tienda |
| A14-13 | Info | Reintento: cotización/variantes/cobertura aún se validan antes de buscar el pedido; el reintento no devuelve el token de upsell |

Sin hallazgos críticos ni altos. No encontré forma de que una marca TOME un dominio ajeno (exige TXT bajo ese nombre) ni de envenenar la caché con la marca equivocada (el valor sale siempre de la base).

## Hallazgos

### A14-01 · Medio · Registro sin verificar bloquea el dominio; sin re-verificación
- Evidencia (HTTP, servidor 3914): la marca A registra el dominio de B (sin TXT) y B ya no puede registrarlo:
  ```
  python3 req.py a6fbcf2b7b0 PUT /api/integracion/dominio '{"dominio":"HTTPS://Live.Marca-B.example./x"}'
  200 {"dominio":"live.marca-b.example","estado":"pendiente_dns",...}
  python3 req.py a594c6bcd86 PUT /api/integracion/dominio '{"dominio":"live.marca-b.example"}'
  409 {"error":"dominio_en_uso"}
  ```
- Causa: `supabase/migrations/20261011000015_brand_domain.sql:12` índice único `where live_domain is not null` (incluye pendientes); `memoryStore.setBrandDomain` igual. El pendiente no caduca.
- Además, `dnsVerified` solo se llama mientras `!d.verifiedAt` (`src/app/api/integracion/dominio/route.ts:14`): si la marca pierde/vende/deja vencer el dominio o borra el TXT, sigue ligado a ella para siempre y el nuevo dueño (si es otra marca) recibe `409 dominio_en_uso`. No hay forma de liberarlo salvo SQL.
- Corrección: unicidad solo entre verificados (`unique ... where live_domain_verified_at is not null`) y verificación atómica (`PATCH ... live_domain=eq.X` + condición de que ninguna otra marca lo tenga verificado; la base lo garantiza con ese índice). Pendientes caducan (p. ej. 7 días). Re-verificación periódica del TXT (p. ej. diaria; tras N fallos → `pendiente_dns` y deja de servirse). Prueba: B gana el dominio aunque A lo haya registrado antes sin TXT.

### A14-02 · Medio · Host no verificado = dominio principal (falla abierto)
- `brandForHost` devuelve `null` para cualquier host que no sea un dominio verificado (`src/server/domains.ts:66-79`, comentario «null = dominio principal (o desconocido)»), y en error de base guarda `null` 60 s (`domains.ts:75-77`).
- Evidencia HTTP (3914):
  ```
  == Host otro.example            /v/aud-656e1e1e 200 · /v/aud-25b5d075 200 · /t/aud-25b5d075 200 · /admin 307→/admin/login · /admin/login 200
  Host pendiente.marca.invalid   /  200 · /admin/login 200 · /v/aud-656e1e1e 200   (dominio PENDIENTE de «Audit 89dc», live de otra marca)
  ```
  Tras `PUT {"dominio":null}` de la marca B, a los 60 s `Host: live.marca-b.example` → `/admin/login=200`, `/v/aud-656e1e1e=200` (ver A14-04).
  Base caída (`cache-probe.ts`): `base caída, primera visita a live.marca-a.example → null` y `base de vuelta (misma caché) → null (sigue null durante 60 s)`.
- Impacto: durante el «pendiente_dns» (la adenda pide crear CNAME y TXT a la vez), tras quitar/cambiar el dominio, o con la base intermitente, el dominio de la marca muestra lives de otras marcas y el login del panel — justo lo que D-59 dice que no pasa. Cualquier dominio de terceros que apunte a la IP de Live (si el proxy tiene sitio por defecto) obtiene un espejo completo. El login en sí queda bloqueado por `sameOrigin` con APP_ORIGIN (403), así que no hay robo de sesión, pero es una superficie de suplantación innecesaria.
- Corrección: lista cerrada. «Principal» solo si host == `mainDomain()` (más bucle local / IP privada en modo de prueba). Cualquier otro host: marca verificada → aislado; si no → 404 (o 308 a APP_ORIGIN con la misma ruta). Error de base → 503 y no se guarda en caché. Prueba: Host desconocido → 404 en `/`, `/v/*`, `/admin/*`.

### A14-03 · Medio · «activo» y enlaces con el dominio sin comprobar CNAME ni HTTPS
- `publicOrigin` usa `https://<dominio>` en cuanto `verifiedAt` existe (`src/server/domains.ts:82-87`), y `verifiedAt` depende solo del TXT (`route.ts:14`). Nada comprueba que el dominio llegue a Live ni que tenga certificado; la adenda deja el certificado y la regla de Traefik como paso manual del despliegue.
- Evidencia: respuesta real del PUT → `{"tipo":"CNAME",...,"valor":"(pendiente: lo define el despliegue)"}` y a la vez la API dará `estado:"activo"` en cuanto aparezca el TXT. Con la marca A verificada por SQL, `GET /api/integracion/lives` ya devuelve `"url":"https://live.marca-a.example/v/aud-656e1e1e"`.
- Impacto: entre la verificación del TXT y la configuración manual del certificado/ruta, los enlaces de seguimiento por WhatsApp (`followupSync.ts`, se envían una sola vez), el `event_source_url` de las conversiones (`solicitudes`, `upsell`, `conversionSync`) y las URL del resumen apuntan a un https que no responde o da error de certificado. El panel de la tienda lo muestra en verde.
- Corrección: dos fases: TXT ok → `verificado_dns`; `activo` (y `publicOrigin`) solo tras una comprobación https propia (p. ej. `GET https://<dominio>/api/salud?t=<token>` que devuelva el token) o activación explícita del operador tras emitir el certificado. Exponer `pendiente_certificado` en la API.

### A14-04 · Bajo · `clearDomainCache()` no limpia la caché que usan las páginas
- Evidencia (build de PRODUCCIÓN, 3915): con `live.marca-b.example` verificado, `/admin/login=404`; `PUT {"dominio":null}` → `200 {"estado":"sin_dominio"}` y en la base `(null)`; luego:
  ```
  t+0s..t+50s /admin/login=404   t+60s /admin/login=200
  ```
  Mismo resultado en `next dev`. La ruta API y las páginas cargan `domains.ts` por separado (lo mismo que `auth.ts` resuelve con `globalThis`), así que `clearDomainCache()` en `route.ts:16,76` no afecta a `hostBrand()`.
- Impacto: al quitar o cambiar el dominio sigue sirviéndose hasta 60 s; al verificar, un `null` cacheado retrasa el servicio hasta 60 s. Con varias instancias ocurre igual. Menor, pero el código asume lo contrario.
- Corrección: caché en `globalThis` (como `__lvRevoked`) y documentar los 60 s para multi-instancia, o TTL corto (10 s).

### A14-05 · Bajo · Caché de hosts sin límite + consulta por Host
- Evidencia (`node --expose-gc --experimental-strip-types cache-probe.ts` con un store falso): `hosts distintos 200000 → consultas a la base: 200000 · heap + 25.4 MiB (no se libera hasta clearDomainCache)`.
- Impacto: con un proxy que reenvíe cualquier Host (sitio por defecto de nginx, acceso directo al puerto) cada Host inventado cuesta una consulta a PostgREST y memoria permanente (las entradas vencidas no se borran).
- Corrección: resolver A14-02 (lista cerrada) y caché LRU acotada (p. ej. 1 000) que borre al vencer; no consultar la base para hosts que no estén en una lista precargada de dominios verificados (recargada cada 60 s).

### A14-06 · Bajo · Carrera del reintento acepta datos distintos (regresión de A12-03)
- `src/app/api/solicitudes/route.ts`: la comparación `same` solo se hace con `findOrderByRequest` antes de crear; en el camino `created === false` (carrera) ya no hay comparación (se quitó el chequeo de A12-03) y responde 200 con el pedido ajeno (`route.ts:129` y la respuesta posterior).
- Evidencia (`race2.py`, 12 pares simultáneos, mismo `requestId`, nombre y dirección distintos):
  ```
  CARRERA: a7619ed5-... {'A': (201, 'LV-94135762'), 'B': (200, 'LV-94135762')}
  ...
  intentos 12, carreras con 200 (datos distintos aceptados): 8
  ```
  Secuencial sí funciona: `1 original 201 · 2 mismo reintento 200 (mismo código) · 3 otro nombre 409 replay:true`.
- Impacto: un comprador cuyo primer envío quedó en vuelo (la red falló en el navegador, `requestId` se conserva) corrige la dirección y reenvía → ve «pedido confirmado» con su dirección nueva y el código del pedido guardado con la vieja. Antes de f53affa al menos campaña/cantidad/total se comparaban también en la carrera.
- Corrección: extraer la comparación a una función y aplicarla también cuando `!created` (409 `replay` si difiere). Prueba de carrera con datos distintos.

### A14-07 · Bajo · `X-Forwarded-Host` con cualquier proxy y primer valor
- `src/server/hostBrand.ts:8` usa XFH si existe y TRUSTED_PROXY no está vacío; `brandForHost` toma `split(",")[0]` (`domains.ts:67`). nginx no fija ni borra XFH por defecto (lo reenvía tal cual); `clientIp` en modo nginx usa el ÚLTIMO salto, este código el PRIMERO.
- Evidencia HTTP (3914, TRUSTED_PROXY=nginx, `Host: live.marca-a.example`):
  ```
  XFH=127.0.0.1:3914                        /admin/login 200   /v/aud-25b5d075 200
  XFH=live.marca-b.example                  /admin/login 404   /v/aud-25b5d075 200
  XFH=zzz.example, live.marca-a.example     /admin/login 200   /v/aud-25b5d075 200
  ```
- Impacto bajo: el cliente solo se lo hace a sí mismo (páginas `force-dynamic`, sin caché compartida) y los lives son públicos; pero el aislamiento por host no es una frontera de seguridad y no debe usarse como tal.
- Corrección: con nginx/Traefik usar `Host` (exigir `proxy_set_header Host $host`) o el último valor de XFH; documentar la configuración requerida del proxy. Con Vercel, XFH lo fija la plataforma.

### A14-08 · Bajo · HSTS `includeSubDomains` en dominios de marca
- `next.config.ts:43` envía `Strict-Transport-Security: max-age=31536000; includeSubDomains` en todas las rutas. Evidencia (build de producción, `Host: live.marca-a.example`): `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
- `normalizeDomain` acepta dominios raíz (`mimarca.com`). Si una marca usa su raíz, Live impone HTTPS durante un año a TODOS sus subdominios (correo web, sistemas internos en http, etc.).
- Corrección: exigir subdominio (≥3 etiquetas, o lista de sufijos públicos) o enviar HSTS sin `includeSubDomains` en hosts distintos del principal (requiere `proxy.ts`/middleware o cabecera por host en el proxy).

### A14-09 · Bajo · `/api/admin/*` existe en dominios de marca
- `src/app/admin/layout.tsx` solo cubre las PÁGINAS `/admin/*`. No hay `proxy.ts`/middleware; las rutas `src/app/api/admin/*` (login, logout, pedidos.csv, contactos.csv, campañas, estado, reintentar) responden en cualquier host. Hoy quedan protegidas por la cookie `lv_admin` host-only + `SameSite=Strict` y `sameOrigin` contra APP_ORIGIN (login desde un dominio de marca → 403); sin APP_ORIGIN, `sameOrigin` compara con `Host` y el login funcionaría en el dominio de la marca.
- Evidencia: lectura de código (`pedidos.csv/route.ts:30-33` responde 401 «No autorizado» sin mirar el host). En mi entorno el panel no está configurado, por eso el HTTP devolvió 404 «Panel no configurado» en todos los hosts; no pude mostrar el 401 en un dominio de marca.
- Corrección: `src/proxy.ts` (Next 16) que devuelva 404 a `/admin` y `/api/admin` cuando el host no sea el principal (cubre páginas y API en un solo punto).

### A14-10 · Bajo · `PUT` con JSON `null` → 503
- Evidencia: `python3 req.py a594c6bcd86 PUT /api/integracion/dominio 'null'` → `503 {"error":"temporal"}` (`body.dominio` sobre `null` lanza TypeError dentro del `try`). Con `1` → 422. La firma ya quedó gastada.
- Corrección: `if (!body || typeof body !== "object" || Array.isArray(body)) return 422`.

### A14-11 · Info · IDN / punycode
- Evidencia: `café.example` → 422; `xn--caf-dma.example` → 200; `live.xn--p1ai` → 422 (TLD con regex `^[a-z]{2,24}$`, `domains.ts:18`; mismo patrón en la restricción de la migración). Mayúsculas, punto final, puerto y esquema funcionan: `Host: LIVE.MARCA-A.EXAMPLE.` → mismas respuestas que `live.marca-a.example`.
- Corrección opcional: `domainToASCII` (node:url) antes de validar y aceptar TLD `xn--[a-z0-9-]+` (JS y SQL), o documentar en la adenda que se envía en punycode.

### A14-12 · Info · DNS en línea y límite compartido
- El GET resuelve el TXT en línea con tope de 4 s (`domains.ts:48-58`); `resolveTxt` es asíncrono (c-ares), no bloquea otras peticiones. Medido con dominio `.invalid`: 0,29 s. El temporizador de 4 s no se cancela (inocuo).
- El límite `dominio:<ip>` (30/min) se aplica antes de la firma y por IP: todas las marcas de Comercio Colombia salen de la misma IP del servidor de la tienda y comparten esos 30/min (igual que `lives`, 60/min).
- Recomendación: documentar en la adenda un timeout ≥ 5 s en «Verificar ahora»; límite por marca después de validar la firma (manteniendo uno por IP más alto antes).

### A14-13 · Info · Alcance del arreglo A13-01
- La búsqueda del reintento (`route.ts`, tras `withExtras`) sigue DESPUÉS de `validateOrder` (cobertura), `quote` (paquete) y `validateItems`: si la oferta/cobertura cambió entre el envío y el reintento, el reintento legítimo recibe 409 `stale`/422 en vez del pedido ya creado (no se pierde el `requestId`, así que no duplica salvo recarga). La respuesta de reintento no incluye `upsell` (el comprador no ve la oferta si el primer 201 se perdió). Aceptable; anotar.

## Verificación de A-013

| # | Estado | Evidencia |
|---|---|---|
| A13-01 | ✅ secuencial · ⚠️ carrera (A14-06) | `orders.py`: 201 → reintento igual 200 mismo código → otro nombre 409 `replay` → mismo con `expectedTotalCop` viejo 200 (ya no choca con comprobaciones) |
| A13-02 | ✅ | Comparación con `prev.totalCop - (prev.upsellCop ?? 0)`; desaparece el chequeo invertido |
| A13-03 | ✅ | `pendingConversions` filtra `suppressed_at`/estado (supabase y memoria); `conversions.ts:143` no envía suprimidos/cancelados/rechazados |
| A13-04 | ✅ | `?desde=2026-10-01&x=1` → 422 «parámetro desconocido: x»; `?desde=2026-10-11T00:00` → 401; `?desde=2026-02-30` → 422; `?desde=` → 422. (Parámetro repetido `desde&desde` se acepta con el primero; inocuo) |
| A13-05 | ✅ | `?desde=2026-10-11&hasta=2026-10-11` → `"desde":"2026-10-11T05:00:00.000Z","hasta":"2026-10-12T05:00:00.000Z"`; 366 días incluidos OK, 367 → 422 |
| A13-06 | ✅ (código) | `OrderForm.tsx:126` `useEffect(..., [])`; el diálogo ya no roba el foco. No re-probado en navegador |
| A13-07 | ✅ parcial (decisión de Andrés) | `localStorage` 24 h; texto por defecto sin promesa de precio |
| A13-08 | ✅ (código) | Galería en `phase==="data"` si no hay pasos de selección; `/t` pasa `images` |
| A13-09 | ✅ | `route.ts:85` `policy && body.policyVersion !== policy.version` → 409 aunque falte |
| A13-10 | ✅ | Prueba nueva en `tests/a012.test.ts` pasa |

## Otras comprobaciones sin hallazgo
- Firma: GET firma la ruta con consulta; PUT de un solo uso: reenvío idéntico → `409 firma_repetida`.
- Aislamiento con dominio verificado: `/v` y `/t` y `/v/*/gracias` de otra marca → 404; `/` → 307 `location: /v/<su live>` (relativo); `/admin` y `/admin/login` → 404.
- Cookies: `lv_s` (Path=/api/eventos, host-only) y `lv_admin` (host-only, SameSite=Strict) funcionan por host; las APIs públicas no usan `sameOrigin`, así que pedidos/eventos/chat funcionan en el dominio de la marca. CSP con `'self'` funciona en el dominio de la marca.
- Migración 15: down → 0 columnas; up y up de nuevo (idempotente) OK; restricción rechaza mayúsculas (`Live.Mayus.example` → violación del check).
- No se puede registrar el dominio principal ni sus subdominios ni IPs (422). Un dominio verificado de otra marca → 409.
