# A-009 · Paquete de auditoría
Repositorio: ~/proyectos/live-24-7 · main@f6ce2c3 · base: 538d409 (`git diff 538d409 HEAD`)
Nivel: dinero (precio y total), entradas públicas y migración.

## Alcance
- `src/lib/pricing.ts` (normalizeOptions, quote, validateItems, parseTiers, validateOptions), `src/app/api/solicitudes/route.ts` (cálculo del precio en el servidor), `src/lib/order.ts` (orderWhatsappText), `src/components/OrderForm.tsx` (3 pasos), `src/components/CampaignEditor.tsx`, `src/server/{supabaseStore,memoryStore,types}.ts`, `src/app/admin/page.tsx`, `src/app/api/admin/pedidos.csv/route.ts`.
- Migración `20261011000005_packs{,.down}.sql`: `products.options`, columnas del pedido (`quantity`, `items`, `discount_cop`, `total_cop`), CHECK `orders_pack_check`, trigger `orders_fill_total` y `save_campaign` redefinida.
- Requisitos: el navegador no puede fijar ni alterar el precio, el descuento ni la cantidad fuera de lo configurado; una variante válida por unidad; un paquete nunca cuesta más que las unidades sueltas; la base rechaza totales incoherentes; el CSV no permite inyección de fórmulas.

## Comprobaciones
`bash scripts/db-local.sh check` (24/24), `TEST_REST_URL=… npm test` (63/63), `npx tsc --noEmit`.

## Limitaciones
- No toques el servidor `100.66.75.77:3247` ni la base `live247`. Usa `DB_NAME=live247a9 PG_PORT=55472 REST_PORT=55473` con `TEST_PG_CONTAINER=live247a9-pg`.
- No ejecutes `npm run build` en el repositorio.
- Sin red externa.
