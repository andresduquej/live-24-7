# A-007 · Evaluación (sobre 95b427e)
Resultado: 0 críticos, 0 altos, 2 medios, 5 bajos y 7 informativos. Todos los medios y bajos aceptados y corregidos.

| Hallazgo | Decisión | Corrección | Verificación |
|---|---|---|---|
| A7-01 · Logout que no revoca si la base falla | Aceptado | Se reintenta; si falla, aviso `e=salida` y se conserva la cookie | Con la base caída: redirección a `/admin?e=salida`, sin borrar la cookie. Al reintentar: login; la cookie vieja da 307 |
| A7-02 · Tabla de intentos sin límite | Aceptado | `purge_old_data` limpia los intentos de login de más de 1 día y las sesiones vencidas, con índice por `created_at`. El down restaura la versión anterior | Prueba: 50 intentos viejos → 0; down→up correcto |
| A7-03 · Dos fuentes de video en la base | Aceptado | `check (num_nonnulls(...) = 1)` | Prueba: el UPDATE con dos fuentes falla |
| A7-04 · LOCAL_TEST_MODE demasiado amplio | Aceptado | Solo con origen http de red privada (Tailscale, 10/8, 192.168/16) | https público → bloqueado; IP pública → bloqueado; Tailscale → arranca. Riesgo residual aceptado: en la red Tailscale de Andrés se comparte una sola IP para el límite de login |
| A7-05 · Sin tiempo límite hacia la base | Aceptado | `AbortSignal.timeout` de 8 s, configurable | Prueba: falla en menos de 2 s con un límite de 300 ms |
| A7-06 · Pruebas atadas al contenedor `live247-pg` | Aceptado | Se configura con `TEST_PG_CONTAINER` | 48/48 |
| A7-07 · Iframe alcanzable con Tab | Aceptado | `inert` en el contenedor | Compila; falta revisarlo a mano en un navegador real |
| Informativos | Comentario del login actualizado. P-25: el aviso de privacidad debe mencionar YouTube (`youtube-nocookie`). El resto se acepta tal como está | — | — |
