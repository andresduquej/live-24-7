# Evaluación de A-001 (ronda 1) · informe sobre 6909689

Corregido en el commit indicado al final. Verificación: `TEST_REST_URL=… npm test` 25/25 → luego 26 (incluye Cali); HTTP manual; navegador 360 px.

| ID | Sev. | Decisión | Qué se hizo | Evidencia |
|---|---|---|---|---|
| H-01 | alto | ✅ Aceptado | `clientIp` según `TRUSTED_PROXY` (vercel → `x-real-ip`; nginx → último salto; local → "local"). Tope global de login (50/15 min) además del de IP | Prueba unitaria; HTTP: XFF rotando → 429 al 4.º |
| H-02 | medio | ✅ Aceptado | Un mapa por propósito; desalojo del más antiguo, nunca `clear()` | Prueba: 10.050 claves `ev:` no desbloquean login |
| H-03 | medio | ✅ Aceptado | Función SQL `allow_submit` con `pg_advisory_xact_lock`; llamada por RPC | 20 simultáneas, máx. 5 → exactamente 5 |
| H-04 | medio | 🟡 Decide Andrés (propuesta D-29) | Panel = solo operador interno (D-03). A3 aplicará cuando las marcas tengan acceso; entonces sesión por marca + filtro `brand_id` | — |
| H-05 | medio | ✅ Aceptado (plazos → Andrés) | `purge_old_data()`: intentos 1 día, eventos 180 días, anonimiza pedidos cerrados a 365 días. `allow_submit` purga lo vencido por IP. Falta programarla (pg_cron) | Prueba RPC 200 con conteos |
| H-06 | medio | ✅ Aceptado | `products!inner` + `products.active=eq.true` | Producto inactivo → campaña `null` |
| H-07 | bajo | ✅ Aceptado | Cookie `Secure` si HTTPS o producción; `iniciar.sh` solo escucha en 127.0.0.1 | Revisión |
| H-08 | bajo | ✅ Aceptado | Sin `IP_HASH_SALT` en producción → error | Revisión |
| H-09 | bajo | ✅ Aceptado (sin máquina de estados) | `false` → aviso "ya no existe"; historial `order_status_changes` por trigger. Transiciones libres a propósito: el operador corrige errores | Prueba historial; HTTP `e=noexiste` |
| H-10 | bajo | ✅ Aceptado | Orden `created_at desc, id desc`; error capturado (503); aviso y cabeceras si se trunca | HTTP: x-total-rows = x-exported-rows |
| H-11 | bajo | ✅ Aceptado | `readBody` con tope (pedido 4 KB, evento 1 KB, panel 2 KB) | 10 KB → 413 |
| H-12 | bajo | ✅ Aceptado | `scrypt` asíncrono | Prueba |
| H-13 | bajo | 🟡 Parcial | Sesión 12 h → 8 h. Revocación por época → pendiente P-20 | Prueba de vencimiento |
| H-14 | bajo | ✅ Aceptado | Migración revoca todo a `anon`/`authenticated`; la BD local simula los permisos por defecto de Supabase | `db-local.sh check`: 8/8 denegados |
| H-15 | bajo | ✅ Aceptado | Scripts pasan claves a curl por stdin (`-K -`) | Probado contra Supabase real: 200 |
| H-16 | info | ✅ Aceptado | `APP_ORIGIN`; ya no se usa `x-forwarded-host` | Prueba unitaria; HTTP 403 |
| H-17 | info | ✅ Aceptado | Reintento de código ante 409 (hasta 3) | Prueba `CodeConflictError` |
| H-18 | info | ✅ Parcial | Búsqueda idempotente excluye borrados | — |
| H-19 | info | 🟡 Parcial | Pasarela real acepta `apikey` con `sb_secret_` (GET /rest/v1/ → 200). Falta probar escritura cuando el esquema esté aplicado | curl real |
| H-20 | info | ✅ Aceptado como está | El `'` en `+57…` evita fórmulas; documentado | — |
| H-21 | info | ✅ Aceptado | Caché de campaña 30 s y cachea "no publicada"; correo validado en BD; `updated_at` por trigger | — |
