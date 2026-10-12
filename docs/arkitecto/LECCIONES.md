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
| L-17 | Antes de responderle al agente de otra sesión (y antes de pedirle a Andrés que pegue algo), revisar su carpeta compartida: puede haber una respuesta nueva no pegada en el chat. | `RESPUESTA-2-TIENDA-v1.md`, `RESPUESTA-5-TIENDA-v1.md` (cambiaba firma y formulario SSO) y `RESPUESTA-6-TIENDA-v1.md` (con un «alto al cruce» añadido a la -5) aparecieron solo en el disco | Verificada (3 veces) |
| L-18 | Arrancar servidores de prueba con `env -i` además de `--env-file`: Node no pisa variables ya exportadas, y la terminal compartida puede heredar las de otro proceso (el servidor quedó apuntando a la base de un auditor). | Servidor 3247 contra 55523 tras un reinicio | Verificada |
| L-19 | Lanzar `codex exec` sobre una copia hecha con `git archive` (sin `.git`) con `--skip-git-repo-check`; sin esa opción termina en segundos sin informe. | A-016: primer intento «Not inside a trusted directory» | Verificada |
| L-20 | Las pruebas HTTP contra el servidor local comparten la IP «local» y gastan los mismos límites por IP: contar las peticiones por corrida (SSO 20 cada 10 min) o esperar a que venza la ventana antes de repetir. | Tercera corrida de `sso-http.mts` → 429 | Verificada |
| L-21 | En pruebas de navegador sobre http fuera de localhost no existe `crypto.randomUUID` (contexto no seguro): generar el UUID con `crypto.getRandomValues`. | Prueba A15-01 en Chrome | Verificada |
| L-22 | `pgrep -f` y `pkill -f` también encuentran el shell que los lanza, porque el patrón está en su propia línea de comandos. Un bucle de espera nunca termina y `pkill` mata su propio shell. Usar el truco `[n]ext build` / `[t]3-http`, o esperar por PID. | El bucle de espera llegó al tiempo máximo; `pkill -f "seq 1 110"` terminó con SIGTERM | Verificada |
| L-23 | Si `terminal` recibe un tiempo máximo mayor de 600 s, pasa la orden a segundo plano y no devuelve la salida. En primer plano corta a los ~420 s. Separar pruebas y compilación en llamadas de menos de 400 s. | Pruebas, compilación y HTTP en una sola llamada con 900 s | Verificada |
| L-24 | Un documento que la otra parte ya leyó no se edita: los cambios van en uno nuevo. Si no, cada lado valida una versión distinta. | La tienda validó RESPUESTA-LIVE-3 en `dd477ef` mientras Live la seguía editando (D-70) | Verificada |
| L-25 | El aviso de que terminó un proceso en segundo plano puede no llegar; el proceso puede incluso desaparecer de `process_manage list`. Al retomar, o si el aviso tarda más de lo esperado, revisar directamente el archivo de salida (`informe.md`, `codex.log` con «terminó: 0») y no dar el proceso por «aún corriendo». | El informe de A-018 se terminó a las 00:35 sin aviso; se leyó a las 06:37 | Verificada |
| L-26 | En la base de pruebas compartida, los archivos de prueba corren **en paralelo**. Un pedido que una prueba deja listo para enviar lo puede tomar el ciclo de otro archivo (toma solo 10 por vuelta) y dejar sin turno el suyo. Las pruebas que no necesitan el ciclo deben crear los pedidos con envío diferido y tomar su fila por id. | Las pruebas de `a018` hicieron fallar 3 de `a010` en la suite completa (`a010` sola: 6/6); con envío diferido, 165/165 dos veces | Verificada |
| L-27 | Si se edita una migración ya aplicada en local (D-30), reaplicar también **todas las posteriores**: las funciones de la editada pisan las versiones nuevas. | A21-01 volvió a fallar tras reaplicar la 23 encima de la 24 | Hipótesis (1 vez) |
| L-28 | Para probar una carrera dentro de una transacción: una costura en la base hace esperar a la función, el dato concurrente entra por **SQL desde otra sesión** y la precondición se mide con el reloj de la base. Por HTTP, la creación a veces esperaba fuera de la base y la prueba no reproducía nada. | A21-01: el pedido B tardó 1,4–3 s por HTTP, sin candados en `pg_locks` | Hipótesis (1 vez) |
| L-29 | Al comparar el esquema local con el de Supabase, dejar fuera las funciones de extensiones: en el Postgres local `pgcrypto` vive en `public` y en Supabase en `extensions`. | A21-05: el inventario difería solo en funciones de pgcrypto | Hipótesis (1 vez) |
| L-30 | Un borrado sin cascade sale en el orden que da `pg_depend`: primero las funciones que usan el tipo de una tabla, luego las tablas y al final el resto de funciones (disparadores y `check` dependen de ellas). | A21-03: «cannot drop … other objects depend on them» hasta ordenar así | Hipótesis (1 vez) |
| L-31 | En la base de pruebas compartida, los envíos y supresiones que dejan las corridas anteriores se siguen reintentando hasta 72 h. Cuando varios se vencen a la vez, el ciclo los toma primero (por `next_at`) y deja sin turno a los de la prueba. Hay que cerrarlos antes de cada corrida: `npm pretest` → `scripts/limpiar-base-pruebas.sh`, solo en live247t. | 177/183 → 183/183. Había 11 pedidos de anoche tocados por el ciclo y quedaban 119 envíos y 167 supresiones abiertos. Es la misma familia que L-26 | Verificada |
