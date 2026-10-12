# A-014 · Evaluación y correcciones (dominio propio D-59 + verificación de A-013; commit auditado f53affa)

13 hallazgos (0 críticos, 0 altos, 3 medios, 7 bajos, 3 informativos). Migración 16 `domain_phases` (up×2/down×2/up probado en live247 y live247t).

| # | Sev. | Decisión | Cómo / evidencia |
|---|---|---|---|
| A14-01 | Medio | ✅ | Único solo entre verificados (índice parcial); pendientes caducan a 7 días; barrido cada 15 min re-verifica el TXT y desactiva tras 24 h sin él. Prueba: dos marcas registran el mismo, la que verifica se lo queda, la otra ve `dominio_en_uso` |
| A14-02 | Medio | ✅ | Principal = host de APP_ORIGIN (+ `LIVE_EXTRA_HOSTS`, localhost fuera de producción); marca = dominio ACTIVO; el resto 404. Base caída sin mapa previo → error (nunca «principal»). HTTP: Host `otro.example` → 404 en `/`, `/v/…`, `/admin/login`, `/api/admin/*` |
| A14-03 | Medio | ✅ | Dos fases: TXT → `pendiente_https`; se activa cuando `https://<dominio>/api/dominio/eco` responde con su host (sin redirecciones, sin IP privada). Solo el activo se sirve y entra en enlaces. HTTP: verificado sin activo → 404 |
| A14-04 | Bajo | ✅ | Mapa en `globalThis`, 30 s, una consulta para todos los hosts; se limpia al activar/desactivar |
| A14-05 | Bajo | ✅ | Sin consulta por host: prueba con 2.000 hosts inventados → 1 consulta |
| A14-06 | Bajo | ✅ | La carrera compara también cuando el pedido no se crea. HTTP: 5 carreras con datos distintos → [201, 409] |
| A14-07 | Bajo | ✅ | Solo cabecera Host (Vercel y Traefik la conservan); X-Forwarded-Host ignorado. HTTP: probado → 404 |
| A14-08 | Bajo | ✅ | HSTS sin `includeSubDomains` |
| A14-09 | Bajo | ✅ | `src/proxy.ts`: `/admin` y `/api/admin/*` → 404 fuera del dominio principal (sin consultar la base) |
| A14-10 | Bajo | ✅ | Cuerpo que no sea objeto con `dominio` → 422 |
| A14-11 | Info | ✅ | IDN → punycode (`domainToASCII`); TLD `xn--` aceptados |
| A14-12 | Info | ✅ | Límite 120/min por IP y 30/min por marca |
| A14-13 | Info | ⚠️ Aceptado | Cobertura/paquete/variantes se validan antes del reintento (si la campaña cambió, el reintento recibe 422: correcto); el reintento no devuelve la oferta de upsell (la ventana ya se mostró) |

Pruebas: 120/120 (base aislada). Pendiente: auditoría A-015 (D-60 + estas correcciones).
