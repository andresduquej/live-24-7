# A-016 · Evaluación (informe de Codex `informe.md`, solo lectura, sesión nueva)

Versión auditada: `04acd23..f40a5e6` (correcciones de A-015, D-63, D-64, D-65, D-66). D-67 (T3) no estaba en el alcance → A-017.

El auditor confirma A15-01, A15-02 (flujo normal) y A15-03 corregidos, y sin hallazgo en: formato SSO de la tienda (D-65), sesión pendiente y confirmación (D-66), GET firmados sin método, resumen con `pedidos`/`creado`, catálogo (validación, XSS, lectura entre marcas) e IPv6.

| # | Severidad | Decisión | Corrección | Evidencia |
|---|---|---|---|---|
| A16-01 | Medio | ✅ Aceptado | `revokePrevious` (src/server/sso.ts): la sesión anterior se revoca **primero en la base** (un reintento) y solo entonces en memoria; si la base falla, la confirmación responde 503, **no abre la sesión nueva** y el acceso pendiente sigue sirviendo para reintentar (el `jti` se gasta después). | Prueba primero en rojo y luego verde (`sso.test.ts`: base caída → `false`, 2 intentos, la sesión anterior intacta). HTTP: `scratch/sso-http.mts` 25/25 tras el cambio. La ruta con la base realmente caída no se probó por HTTP. |
| A16-02 | Medio, a verificar | ⚠️ Aceptado en parte | Las últimas zonas conocidas de la tienda valen como máximo **7 días** si la tienda no responde (antes, sin límite). Sin zonas conocidas, Live **sigue tomando el pedido** (diseño de la cola: no perder ventas si la tienda cae); si la tienda no envía a esa zona responde `422 zona_sin_envio` → «rechazado por la tienda» con «Avisar al cliente». Bloquear pedidos en ese caso es decisión de Andrés → **P-48**. | `n1n2.test.ts` en rojo y luego verde: a 6 días sirve, a 7 días + 1 ms ya no. |
| A16-03 | Medio | ✅ Aceptado | `db-local.sh reset` ya no borra el volumen (detiene y vuelve a levantar); borrar exige `wipe --yes`, que avisa de hacer respaldo. Uso documentado. | `dblocal.test.ts` en rojo y luego verde (sobre una instancia inexistente: no toca las bases reales). |
| A16-04 | Info | ➡️ Mejora | Mostrar en el editor, en solo lectura, las zonas que excluye la tienda → **P-49**. | — |

## Pruebas
- `npm test` (base aislada): 143/143. `tsc` sin errores. `next build` OK; servidor reiniciado con `env -i`.

## Siguiente
A-017: D-67 (T3, `a869ea1`) + estas correcciones.
