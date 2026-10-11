# Evaluación de A-003 (sobre 120351a)

| ID | Sev. | Estado | Corrección | Evidencia |
|---|---|---|---|---|
| A3-01 | Media | ✅ | Solo los FALLOS cuentan. Por IP se corta a los 10 fallos en 15 min. El tope global ya no corta: espera 1,5 s, así que una contraseña correcta siempre entra | prueba unitaria; curl: 3 fallos y luego la correcta → /admin |
| A3-02 | Media | ✅ | `src/instrumentation.ts`: en producción no arranca sin TRUSTED_PROXY (vercel/nginx), IP_HASH_SALT, APP_ORIGIN https o la clave de Supabase | arranque real rechazado con el mensaje esperado; el local con 127.0.0.1 queda exento |
| A3-03 | Baja | ✅ | Al salir, la sesión queda revocada (lista compartida en globalThis). Una "generación" ligada a la contraseña y a SESSION_EPOCH expulsa a todos | curl: cookie vieja → página 307 a login, CSV 401; 2 pruebas |
| A3-04 | Media | ✅ | purge_old_data anonimiza TODO pedido de más de 365 días; los abiertos pasan a cancelado | prueba de integración (pedido de hace 800 días → anonimizado y cancelado) |
| A3-05 | Baja | ✅ | Validación compartida entre cliente y servidor: recorte, sin caracteres de control ni saltos; CHECK en BD | pruebas |
| A3-06 | Baja | ✅ | Tope de 24 h en tiempos; P0002 → 404, clase 22/23 → 422 | prueba NotFoundError |
| A3-07 | Baja | ✅ | Los id `mem-*` solo se aceptan con el store en memoria; los errores se convierten en notFound | código |
| A3-08 | Info | ✅ | save_campaign impide cambiar la marca de una campaña existente | prueba de integración |
| A3-08b | Info | ⏳ | Concurrencia (dos pestañas: gana la última) | aceptado con un solo operador |
| A3-09 | Info | ✅ | allow_submit rechaza parámetros < 1 | prueba de integración |
| A3-10 | Info | ⏳ | Login y eventos limitados en memoria, por instancia | P-23: contador persistente antes de producción |

Revocación con varias instancias: la lista de "Salir" vive en memoria. En despliegue, la expulsión garantizada es cambiar SESSION_EPOCH.
