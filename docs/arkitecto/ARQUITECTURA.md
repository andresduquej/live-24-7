# Arquitectura · Live 24-7 (piloto)

Actualizado: 2026-10-10 · commit 6909689

```
Comprador (móvil)                       Operador (Andrés)
   │  /v/<slug>  video + comentarios        │  /admin  (contraseña)
   │  /t/<slug>  landing + formulario       │  pedidos · estado · CSV
   ▼                                        ▼
Next.js 16 (servidor)  · /admin/campanas editor ── src/server/store.ts ──┬─ memoria (local/demo)
   │  /api/solicitudes  pedidos               └─ Supabase REST (PostgREST) con secret key
   │  /api/eventos      medición                  RLS activado, sin políticas públicas
   │  /api/admin/*      panel
   ▼
Mux (HLS) ◄── Mux Player en el navegador (sin rastreo ni cookies)
```

## Decisiones técnicas (reversibles)

| Decisión | Motivo | Cómo revertir |
|---|---|---|
| Supabase por REST con `fetch`, sin `@supabase/supabase-js` | Cero dependencias nuevas; superficie mínima | Cambiar solo `src/server/supabaseStore.ts` |
| Navegador nunca habla con Supabase; todo por el servidor | Una sola clave, en servidor; RLS sin políticas = denegado por defecto | Añadir políticas RLS si algún día se usa el cliente |
| Interfaz `Store` con dos implementaciones | Desarrollo y pruebas sin nube; producción con Supabase | — |
| Panel con contraseña única (scrypt) + sesión HMAC 12 h | Piloto operado por el fundador (D-03); sin cuentas de marca aún | Migrar a Supabase Auth cuando entren marcas |
| CSRF por verificación de `Origin` + cookie `SameSite=Strict` | Formularios HTML simples, sin tokens | — |
| Editor de campañas: función SQL `save_campaign(jsonb)` en una transacción | Nunca queda una campaña a medias | Migración 20261011000001 + down |
| Pedidos idempotentes por `request_id` (UUID del navegador) | Un reintento por red lenta no duplica | — |
| Límite de envíos: 10 / 10 min por hash de IP (con sal), atómico en BD | Antispam sin guardar IPs; holgura para redes móviles con IP compartida (CGNAT) | Ajustar constantes en la ruta |
| Eventos con `sendBeacon`, respuesta siempre 204 | La medición nunca rompe la compra | — |
| Precio y producto los decide el servidor | El navegador no puede alterar el precio | — |
| Videos por `mux_playback_id`; `video_src` para pruebas | Mux elegido (D-24) | — |

## Ejecutar

| Comando | Qué hace |
|---|---|
| `bash scripts/db-local.sh up` | Postgres 17 + PostgREST 14.12 locales (Docker, 127.0.0.1:55432/55433) |
| `TEST_REST_URL=http://127.0.0.1:55433 npm test` | Todas las pruebas, incluidas las de integración |
| `npm run build && bash scripts/iniciar.sh` | App en http://127.0.0.1:3247 con secretos de ~/.config/live247 |
| `LIVE_SIN_SUPABASE=1 bash scripts/iniciar.sh` | Demo con datos en memoria |
| `bash scripts/crear-admin.sh` | Contraseña del panel |
| `node scripts/subir-video.mjs archivo.mp4` | Sube un live a Mux y devuelve el playback_id |

## Entorno (nunca en el repo)

`~/.config/live247/`: `supabase.env` (URL, publishable, secret), `admin.env` (hash de contraseña, secreto de sesión, sal de IP), `mux.env`, `dropi.env`. Permisos 600, carpeta 700. Se cargan con `node --env-file` (no se ejecutan).

- Variables de producción obligatorias (el servidor no arranca sin ellas): TRUSTED_PROXY, IP_HASH_SALT, APP_ORIGIN (https), SUPABASE_SECRET_KEY. SESSION_EPOCH: cambiarla expulsa todas las sesiones del panel.
