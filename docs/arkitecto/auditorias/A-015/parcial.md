# A-015 · Evidencia parcial (auditor interrumpido dos veces; sin informe propio)

Recuperada del registro del auditor (deleg_c3321e6a) y comprobada/corregida por el orquestador:

| # | Observación del auditor (salida real) | Decisión |
|---|---|---|
| P1 | Rebinding DNS: `lookup` de la comprobación da IP pública y la conexión del `fetch` se resuelve aparte → 1 conexión a 127.0.0.1:443 | ✅ Corregido: `httpsReady` usa `node:https` con `safeLookup` en la conexión misma (sin hueco) |
| P2 | `privateAddress` dejaba pasar 198.18/15, 192.0.0/24, 192.0.2/24, 64:ff9b::, 2002::, ::7f00:1, fec0:: | ✅ Corregido: IPv4 reservadas/documentación; IPv6 solo 2000::/3 sin 6to4, Teredo ni documentación. Pruebas |
| P3 | Down de la migración 16 falla con dos pendientes del mismo dominio y la misma fecha (índice único) | ✅ Corregido: desempate con `row_number()` (verificado, fecha, id). Probado en transacción |
| P4 | 32 visitantes tras la misma IP (CGNAT): 30 permisos de oferta y 2 × 429; sin permiso la tarjeta mostraba el precio del live y el formulario el de después | ✅ Límite 120/10 min; sin permiso la tarjeta muestra el precio que se cobrará |
| P5 | Cobros con/sin permiso, pack + recargo XL: 99.900 / 120.000 / 185.000 / 225.200, coherentes con el servidor | ✅ Sin hallazgo |
| P6 | `/api/solicitudes`, `/api/eventos`, `/api/oferta` responden en hosts desconocidos | ⚠️ Aceptado: son API públicas; el aislamiento por host es de presentación (páginas y panel) |
| P7 | Variantes de ruta del panel en host ajeno (`/api/%61dmin`, `/API/admin`, `//`, `%2F`) | ✅ 404 o 308 → 404 (comprobado por el orquestador) |
