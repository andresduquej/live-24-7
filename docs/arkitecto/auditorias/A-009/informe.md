# Auditoría A-009 — Paquetes y variantes (D-37)

- Repositorio: ~/proyectos/live-24-7 · HEAD 87b4174 (código f6ce2c3) · base 538d409
- Auditor: sesión subagente independiente (sin historial del proyecto; solo paquete.md + diff).
- Base de pruebas: live247a9 (PG 55472 / REST 55473). Servidor 100.66.75.77 y base `live247` sin tocar.

## Comprobaciones de partida
- `db-local.sh up` → 24/24 denegados a anon/authenticated. `orders`/`products`: solo postgres y service_role.
- `npm test` (TEST_REST_URL=…55473) → 63/63 ✔. `npx tsc --noEmit` → 0 errores.

## Hallazgos


> Nota: la ronda 1 quedó cortada sin hallazgos registrados.

## Ronda 2 (f86bdd9)

- Repositorio: ~/proyectos/live-24-7 · main@f86bdd9 · `git diff 538d409 f86bdd9`. Base local live247a9 (55472/55473), `db-local.sh up` → 24/24 denegados.
- Fuera de alcance por ya conocido: la base no conoce el precio de cada paquete; total > 0; descuento solo con quantity > 1; variantes {size,color}.

### R2-01 · ALTO · El down convierte en silencio cada paquete en 1 unidad y reduce el cobro
- Archivo: `supabase/migrations/20261011000005_packs.down.sql:78-85` (drop de `total_cop`, `discount_cop`, `items`, `quantity`) y comentario `:2` («quedan unidad, precio y datos de entrega»).
- Evidencia (SQL en live247a9): pedido `A9PK3X` price_cop=30000, quantity=3, discount=30000, total=60000 → `packs.down.sql` → queda solo `price_cop=30000` (el código anterior lo muestra como el precio del pedido). Al volver a aplicar `packs.sql`: `quantity=1, discount_cop=0, total_cop=30000, items=[]`. El cobro contra entrega pasa de $60.000 a $30.000 sin error ni aviso; tallas y colores se pierden. También se pierde `products.options` (paquetes configurados).
- Riesgo: reversión en producción → la tienda despacha 3 unidades y cobra 1; no se puede reconstruir.
- Corrección: antes de borrar, `create table orders_packs_backup as select id, quantity, items, discount_cop, total_cop from orders where quantity > 1 or items <> '[]'` (y `products_options_backup`), y en el up restaurarlos si existen; o bien abortar el down con `raise exception` si hay pedidos con quantity > 1 salvo que se fije una variable explícita (`set live247.allow_pack_loss = on`). Corregir el comentario de la cabecera.
