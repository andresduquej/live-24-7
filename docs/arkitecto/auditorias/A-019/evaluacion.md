# A-019 · Evaluación (informe de Codex `informe-codex.md`, solo lectura, sesión nueva)

**Versión auditada:** paquete `c5962ce` (`daa640b..2443b06`): correcciones de A-018 (D-71, migración 21) y P-49.

**Sin hallazgo, según el auditor:** la ruta tienda→Live valida un solo titular y el código `LV-` + 8 hex antes de gastar la firma; la migración 21 repite la validación antes de `nonce_use`; el 422 es genérico; un editor solo ve campañas de su marca; las etiquetas de zonas se escapan (sin XSS); `addUpsell`, `retryOutbox` y `releaseOutbox` no reabren un envío suprimido.

| # | Severidad | Decisión | Corrección | Evidencia (rojo → verde) |
|---|---|---|---|---|
| A19-01 | Alto | ✅ Aceptado | Barrera y congelado **en la base, con su reloj** (`outbox_fence`, `outbox_freeze`, migración 22): solo si el envío sigue abierto, es de este ciclo y el arriendo no venció. La barrera además **renueva el arriendo** (300 s) para la duración del POST. Memoria igual. | `a018.integration.test.ts` «A19-01» ×2: congelaba con el arriendo vencido → ya no |
| A19-02 | Alto | ✅ Aceptado | `ordersToPoll` excluye los pedidos suprimidos (base y memoria) y el trigger `orders_keep_suppressed` impide que un pedido suprimido recupere nombre, teléfono, dirección, correo, guía o rastreo (el estado sí se actualiza). | «A19-02» ×2: seguía en la consulta → excluido; guía/rastreo quedan vacíos |
| A19-03 | Alto | ✅ Aceptado en parte → **D-73** | Del lado de Live: si al suprimir había un **envío en curso** (arriendo vigente con el cuerpo congelado), se programa el reenvío de la supresión de **ese pedido** para cuando venza el arriendo + 30 s, la pida Live o la tienda. Así la tienda la recibe **después** del pedido. Que el pedido «no salga» nunca exige una barrera en la tienda (P-54, opcional). | «A19-03» ×2: el aviso salía de inmediato → espera; sin envío en curso sale ya; pedida por la tienda sin envío en curso no se le devuelve |
| A19-04 | Bajo | ✅ Aceptado | `pedidos` de la supresión por correo = todos los pedidos que suprime (también los del mismo celular con otro correo). | «A19-04» ×2: 2 → 3 |
| A19-05 | Bajo | ✅ Aceptado | Caché de fallos de 60 s en `getZones` (`ZONES_FAIL_TTL_MS`): con la tienda caída, el editor **y el formulario público** no esperan 4 s en cada carga. `force` la salta. | `a019.test.ts`: 2 llamadas → 1 en 60 s |
| A19-06 | Info | ✅ Atendido | Las 9 pruebas nuevas cubren el arriendo vencido real, la consulta de un suprimido, el envío en curso y el conteo. Límite declarado: no hay prueba de concurrencia con un POST real simultáneo. | — |

**Verificación (12 oct, 09:28):** `tsc` 0 · suite 174/174 (base aislada) · migración 22 sube-sube-baja-baja-sube dentro de `begin/rollback` en live247 y live247t · respaldo `backup-live247-20261012-0928.dump` (15 tablas con datos) antes de aplicarla en live247 · build OK · HTTP `a17-http` 5/5, `t3-http` 14/14, `p29-http` 13/13.

**Pendiente:** auditar D-73 y la migración 22 (A-020) ⏳.
