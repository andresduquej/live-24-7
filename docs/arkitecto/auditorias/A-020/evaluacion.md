# A-020 · Evaluación (informe de Codex `informe-codex.md`, solo lectura, sesión nueva)

**Versión auditada:** paquete `8eac23a` (`d6e0c6f..f7561c5`): D-73, es decir, las correcciones de A-019 y la migración 22.

**Sin hallazgo, según el auditor:**
- `outbox_freeze` y `outbox_fence` no dejan pasar un arriendo vencido.
- La renovación de 300 s funciona igual en la base y en memoria.
- `ordersToPoll` y el trigger dejan fuera a los pedidos suprimidos.
- El conteo de la supresión por correo coincide en la base y en memoria.
- `getZones` respeta `force` y su caché de 7 días.
- Los permisos de las funciones nuevas son correctos.
- El `down` de la 22 devuelve las versiones anteriores.

| # | Severidad | Decisión | Corrección | Evidencia (rojo → verde) |
|---|---|---|---|---|
| A20-01 | Alto | ⚠️ Riesgo residual aceptado → P-54 | Sin cambio de código. Live corta su POST a los 8 s (`postOrder`, `timeoutMs = 8000`; `processOutbox` usa ese valor) y el aviso retrasado sale al menos 330 s después. Solo queda el caso de que la tienda procese un pedido más de 5 min después de que Live se rindió; cerrarlo exige una barrera en la tienda (P-54). | `src/server/storeSync.ts:67`, `src/server/tienda.ts:95` |
| A20-02 | Alto | ✅ Aceptado | `suppress_signed` (migración 23) y la memoria reenvían a la tienda los **otros** pedidos del mismo celular que Live suprime al atender su solicitud. El que ella pidió no se reenvía. | `a020.integration.test.ts` «A20-02» ×2: no se reenviaba ninguno → se reenvían B y C |
| A20-03 | Alto | ✅ Aceptado | Restricción `orders_code_canonico` (`LV-` + 8 hexadecimales en mayúscula), validada si no quedan filas viejas fuera de formato; memoria igual. Estado: live247 tenía 0 fuera de formato (validada); en live247t se normalizaron antes 128 pedidos de pruebas antiguas; Supabase real está vacío. Se corrigieron 10 códigos fijos de pruebas antiguas que no tenían esa forma. | «A20-03» ×2: aceptaba `LV-` en minúsculas → lo rechaza. El primer rojo de la base falló por código repetido (la columna es única); se repitió con códigos al azar |
| A20-04 | Medio (a verificar) | ⏳ No aplica hoy → P-55 | Live no tiene forma de desconectar una marca: nada en `src/` escribe `store_key`. P-55 deja la regla para cuando exista. | búsqueda de `store_key` en `src/` |
| A20-05 | Medio | ✅ Aceptado | «Reintentar» pasa por `outbox_retry` (migración 23), que decide en la base y con su reloj: con un arriendo vigente no toca nada y responde `false`. Memoria igual. | «A20-05» ×2: reabría con el envío en curso → ya no lo toca |
| A20-06 | Bajo | ❌ Rechazado | Las cachés solo guardan claves con `TIENDA_TOKEN_<CLAVE>` configurado (`tiendaConfig` devuelve `null` si no existe), así que su tamaño lo acota la configuración del servidor. | `src/server/tienda.ts:18-24`, `src/server/storePolicy.ts:23-28` |
| A20-07 | Info | ✅ Atendido | 6 pruebas nuevas: A20-02, A20-03 y A20-05, cada una en base y memoria. | — |

**Verificación (12 oct, 10:05):**
- `tsc`: 0 errores.
- Suite: 180/180.
- Migración 23: sube-sube-baja-baja-sube en live247 y live247t.
- Respaldo antes de aplicarla en live247: `backup-live247-20261012-1004.dump` (15 tablas con datos).
- Build: OK.
- HTTP: a17 5/5, t3 14/14, p29 13/13, a18 5/5, a18-envio 4/4.
- `scripts/esquema-real.sh`: ✅ con 24 migraciones; 15 tablas y 35 funciones, quitar deja 0 y 0; `anon` no puede ejecutar ni leer nada.

**Pendiente:** A-021 (auditar D-77) ⏳.
