# Evaluación de A-004 (verificación de A-003, sobre 39b85e9)

| Hallazgo | Sev. | Estado | Corrección | Evidencia |
|---|---|---|---|---|
| A3-01: el tope se saltaba en paralelo | Media | ✅ | El intento se reserva con `allow()` de forma síncrona, antes de cualquier await, y se devuelve con `unrecord()` si la contraseña es correcta | 15 logins simultáneos → 10 fallos y 5 "límite"; prueba unitaria |
| A3-02: las exenciones desactivaban las comprobaciones | Media | ✅ | La exención de bucle local no aplica si `VERCEL` está definido y siempre avisa. `ALLOW_MEMORY_STORE` solo exime la clave de Supabase. Avisa una vez si falta la cabecera de IP | código |
| Logout llenaba la memoria | Media | ✅ | Solo se revocan sesiones válidas, con tope de 1.000 | 3.000 logout basura: RSS 91.436 → 91.440 KB; prueba |
| `id` no válido creaba una campaña nueva | Baja | ✅ | Ahora devuelve 400 | curl `{"id":"mem-zzz"}` → 400 |
| 400/404 de la BD sin registro en el log | Baja | ✅ | Se registra con `console.warn` | código |
| U+0085: el editor y Postgres no coincidían | Baja | ✅ | El editor rechaza los caracteres C1, U+2028 y U+2029 | prueba |
| La purga pasa los pedidos abiertos a "cancelado", también en el historial | — | ⏳ Decide Andrés (P-21) | — | — |
| Se editaron migraciones existentes | Baja | ✅ Aceptado | La BD real está vacía y no se ha aplicado nada. Desde la primera aplicación en Supabase real, solo migraciones nuevas (D-30) | — |

Pruebas: 36/36 (con integración). Compilación: 9/9 páginas.
