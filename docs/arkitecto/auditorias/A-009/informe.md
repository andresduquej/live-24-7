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

## Ronda 3 (9a2e5ad)

- Alcance: solicitudes/route.ts, pricing.ts, OrderForm.tsx, CampaignEditor.tsx (producto), admin/campanas/route.ts, admin/pedidos.csv/route.ts. Pruebas con `node --experimental-strip-types` (script en scratch `a9r3.ts`), sin base.

### R3-01 · ALTO · `parseTiers` acepta precios mal escritos y los convierte en paquetes casi gratis
- Archivo: `src/lib/pricing.ts:96-98` (regex `([\d.]+)\s*(.*)` — el resto del número pasa a la etiqueta); `validateOptions` `:109` solo exige `> 0`.
- Evidencia (node): `"3 = 60 000 Pack x3"` → `{qty:3,totalCop:60,label:"000 Pack x3"}`, sin error, `validateOptions` = null, `quote(...,3).totalCop` = **60**. Igual `"3 = 59,900"` → 59 (etiqueta ",900 Pack x3"), `"3 = 60k"` → 60, `"3 = 59.90"` → 5990. El comprador paga $60 contra entrega por 3 unidades; el servidor lo cobra porque es "la configuración".
- Corrección: exigir que la línea sea `^(\d{1,2})\s*=\s*\$?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:\s+(.+))?$` (separador obligatorio entre número y etiqueta; rechazar `,`, `k` y puntos que no agrupen de a 3); en `validateOptions` exigir un piso, p. ej. `totalCop >= qty * unitCop * 0.3` (o descuento máx. 70 %), y mostrar en el editor la vista previa `formatCop(total)` + "ahorro X %" de cada paquete antes de guardar.

### R3-02 · MEDIO · La confirmación y el WhatsApp muestran el total del navegador, no el que guardó el servidor
- Archivo: `src/components/OrderForm.tsx:126` (`setSent({ order, q, ... })`), `:154` (`formatCop((sent?.q ?? q).totalCop)`), `:160` (`orderWhatsappText(code, sent.order, sent.q, ...)`); el servidor sí devuelve `totalCop`/`quantity` (`solicitudes/route.ts:54`) y se ignoran.
- Evidencia (node): opciones al cargar la página `3 = 45000`; el operador las cambia a `3 = 70000` → `quote` del cliente 45000, `quote` del servidor 70000. El pedido se guarda en $70.000 y la pantalla «Pagas $45.000 al recibir» + el mensaje de WhatsApp a la marca dicen $45.000 → disputa en la entrega. Mismo efecto si cambia el precio unitario.
- Corrección: usar `data.totalCop`/`data.quantity` de la respuesta para la pantalla final y el WhatsApp; si difieren de `q`, no confirmar en silencio: enviar `expectedTotalCop` en el POST y que el servidor responda 409 «El precio cambió: ahora $X» si no coincide.

### R3-03 · MEDIO · El editor guarda paquetes incoherentes (etiqueta ≠ cantidad, paquetes mayores más caros por unidad)
- Archivo: `src/lib/pricing.ts:106-115` (`validateOptions`), `:41` (etiqueta libre), `:98`.
- Evidencia (node): `3 = 45000 Pack x3 / 4 = 40000 Pack x3 / 6 = 140000 Pack x6` → `validateOptions` = null. El comprador ve dos «Pack x3» (uno entrega y cobra 4 unidades), el de 4 cuesta menos que el de 3 en total, y el de 6 sale a $23.333/u frente a $15.000/u del de 3 (dos pedidos de 3 = $90.000 < $140.000).
- Corrección: en `validateOptions` exigir total estrictamente creciente con `qty` y precio por unidad no creciente; rechazar etiquetas que contengan un `x<n>`/número distinto de `qty` (o generar siempre la etiqueta `Pack x{qty}` y dejar el texto libre como subtítulo); rechazar etiquetas duplicadas.

### R3-04 · BAJO · Precio unitario: `replace(/\D/g, "")` multiplica por 100 un precio con decimales
- Archivo: `src/components/CampaignEditor.tsx:174`.
- Evidencia (node): `"59.900,50"` → `5990050` ($5.990.050). La vista previa `formatCop` (`:170`) lo deja ver, por eso bajo; pero no hay tope ni aviso, y pegar «$59.900,00» da $5.990.000.
- Corrección: cortar en la coma decimal antes de quitar no-dígitos (`v.split(",")[0]`), y avisar si el precio cambia >10× respecto al guardado.

### R3-05 · INFORMATIVO · Sin hallazgos explotables en servidor de pedidos ni CSV
- `solicitudes/route.ts`: precio/cantidad salen de `quote` con opciones normalizadas desde la base (`supabaseStore.ts:104/306`); `qty` no ofrecida → 422; `validateItems` exige una variante válida por unidad (comparación exacta con la lista configurada); campos extra ignorados. No se encontró forma de pagar menos que lo configurado desde el navegador.
- CSV: `csvCell` antepone `'` a `= + - @ \t \r`, comillas dobladas; `normalizeOrder` hace `trim()` (incluye NBSP), `itemsText` empieza por `1)` y las variantes son las del operador. Sin inyección práctica.
- `admin/campanas/route.ts:37`: `normalizeOptions(..., 0)` descarta en silencio paquetes con qty > 20, total > 1e8 o duplicados antes de `validateDraft` (el editor ya los avisa en cliente; un POST directo los pierde sin aviso).
