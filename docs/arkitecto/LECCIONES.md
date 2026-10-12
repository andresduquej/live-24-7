# Lecciones y preferencias

Pendientes de guardar en Hindsight (banco arkitecto-1): `hindsight_retain` agotó el tiempo de espera (420 s) en 3 intentos el 2026-10-09 y 2026-10-10.

## Preferencias de Andrés (tal como las expresó)

- Quiere que lo guíen **paso a paso, con capturas**: dónde hacer clic y qué copiar en cada pantalla.
- Prioriza la **seguridad del código de terceros**: antes de usar una librería, revisar que no tenga virus, troyanos ni código malicioso.
- Quiere reutilizar código existente (GitHub) en lugar de empezar desde cero.
- Cuando un dato ya estaba definido en los antecedentes, no se le vuelve a preguntar.
- Prefiere que se continúe sin pedir confirmación en lo rutinario.

## Lecciones (una ocurrencia = hipótesis)

| # | Lección | Evidencia | Estado |
|---|---|---|---|
| L-01 | Cuando se guardan credenciales pegadas en terminal, limpiar escapes ANSI, validar formato y verificar contra la API **antes** de guardar, porque al pegar se colaron 13 secuencias de escape y se guardó una Signing Key en vez de un Access Token. | mux.env 2026-10-10 | Hipótesis |
| L-02 | Cuando se leen archivos de secretos, parsearlos (Python), nunca `source`, porque `source` ejecutó una línea corrupta y el error mostró un fragmento del ID en la salida. | Sesión 2026-10-10 | Verificada |
| L-03 | Cuando se recomienda una librería, consultar `npm view` (deprecated, mantenedores, fecha) antes de proponerla, porque se recomendó Vidstack y estaba deprecado. | npm 2026-10-09 | Verificada |
| L-04 | Cuando se pregunta al usuario, revisar primero los antecedentes, porque se preguntó el final del video y ya estaba definido. | Corrección de Andrés | Verificada |
| L-05 | Cuando se recomienda región de nube, medir latencia en vez de suponer cercanía geográfica. | Supabase Virginia: 10–65 ms desde el equipo | Hipótesis |
| L-06 | Las tarifas en antecedentes pueden estar mal: verificarlas en la fuente oficial antes de calcular costos. | Cloudflare Stream "USD 50 base" era incorrecto | Verificada |
| L-07 | Cuando un web component recibe config y fuente por props de React, asignar la config antes que la fuente (o imperativamente), porque el motor HLS nació sin `_hlsConfig` y arrancaba en 720p. | Lab 4G 5,6 → 2,2 s | Verificada |
| L-08 | Cuando se prueba video en navegador headless, traer la pestaña al frente y usar gestos reales (CDP), porque en segundo plano no arranca y el audio exige gesto. | Pruebas 2026-10-10 | Verificada |
| L-09 | Cuando hay que probar contra Supabase sin tocar la nube, usar Postgres + PostgREST locales con un rol `bypassrls`, porque reproduce la API real (embedding, Prefer, count, 416). | 4/4 integración | Verificada |
| L-10 | Cuando se revocan permisos en Postgres para funciones futuras, usar `alter default privileges revoke execute on functions from public` global, porque la versión por esquema no quita el EXECUTE implícito de PUBLIC. | `db-local.sh check` falló y luego 14/14 | Verificada |
| L-11 | Cuando se usa un git worktree con Next/Turbopack, no enlazar node_modules desde fuera: validar con tsc y pruebas y compilar tras fusionar. | Pánico de Turbopack "symlink leaves filesystem roots" | Verificada |
| L-12 | En Next.js, un estado en memoria compartido entre páginas y rutas API (por ejemplo, revocaciones) debe vivir en `globalThis`: cada capa carga el módulo por separado. | curl: la página aceptaba la cookie revocada mientras la API la rechazaba | Verificada |
| L-13 | Cuando se guía a Andrés en una interfaz de terceros, partir de su captura o de su texto pegado y usar el nombre exacto que aparece, porque las rutas de memoria fallaron (YouTube Studio: «Permitir incorporación», no «inserción»). | Corrección de Andrés, 2026-10-11 | Verificada |
| L-14 | Las pruebas de integración corren en una base aislada (D-53), nunca en la del servidor de prueba: el servidor sincroniza en segundo plano y toma filas de las pruebas. | Fallos intermitentes de A10-06 que desaparecieron en `live247t` | Verificada |
| L-15 | Las pruebas de colas o consultas por tandas deben aislar su propia fila, porque la base acumula filas de corridas anteriores. | T-9 y A10-06 fallaban en la 2.ª corrida; con `onlyPoll` 97/97 dos veces | Verificada |
| L-16 | Al quitar UPDATE a un rol, las pruebas que preparan escenarios por REST fallan: preparar con SQL directo (`docker exec`, `TEST_PG_CONTAINER`). | A11 tras revocar UPDATE sobre leads | Verificada |
| L-17 | Antes de responderle al agente de otra sesión (y antes de pedirle a Andrés que pegue algo), revisar su carpeta compartida: puede haber una respuesta nueva no pegada en el chat. | `RESPUESTA-2-TIENDA-v1.md` y luego `RESPUESTA-5-TIENDA-v1.md` (cambiaba firma y formulario SSO) aparecieron solo en el disco | Verificada (2 veces) |
| L-18 | Arrancar servidores de prueba con `env -i` además de `--env-file`: Node no pisa variables ya exportadas, y la terminal compartida puede heredar las de otro proceso (el servidor quedó apuntando a la base de un auditor). | Servidor 3247 contra 55523 tras un reinicio | Verificada |
| L-19 | Lanzar `codex exec` sobre una copia hecha con `git archive` (sin `.git`) con `--skip-git-repo-check`; sin esa opción termina en segundos sin informe. | A-016: primer intento «Not inside a trusted directory» | Verificada |
| L-20 | Las pruebas HTTP contra el servidor local comparten la IP «local» y gastan los mismos límites por IP: contar las peticiones por corrida (SSO 20 cada 10 min) o esperar a que venza la ventana antes de repetir. | Tercera corrida de `sso-http.mts` → 429 | Verificada |
| L-21 | En pruebas de navegador sobre http fuera de localhost no existe `crypto.randomUUID` (contexto no seguro): generar el UUID con `crypto.getRandomValues`. | Prueba A15-01 en Chrome | Verificada |
