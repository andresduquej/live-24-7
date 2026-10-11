# A-011 · Evaluación y correcciones (chat + seguimiento D-52, live D-51; commit auditado 81b6102)

Auditor independiente: 15 hallazgos (0 críticos, 4 altos, 4 medios, 7 bajos). Correcciones en la migración 12
(`20261011000012_a011_fixes`, con down probado: sube ×2, baja y vuelve a subir) y en el código. Regresión en `tests/chat.test.ts`.

| # | Sev. | Decisión | Cómo |
|---|---|---|---|
| A11-01 | Alto | ✅ Mitigado | La autorización dice «Confirmo que este número es mío…»; máx. 3 autorizaciones por IP por hora; un número se autoriza como máximo 1 vez cada 7 días por marca; el permiso es de un solo uso. **Riesgo residual**: no hay verificación por código (doble opt-in). Se le presenta a Andrés como decisión (P-42) |
| A11-02 | Alto | ✅ Corregido | Máx. 3 intentos; tiempo agotado → «revisar» (no se reenvía a ciegas) |
| A11-03 | Alto | ✅ Corregido | La supresión borra el chat de la persona (teléfono o correo); la purga borra el chat de más de 180 días |
| A11-04 | Alto | ✅ Corregido | Sin UPDATE sobre leads para el servidor (A-008 H-09 restaurado); funciones acotadas; la autorización del chat va en columnas propias y no pisa la de «Avísame» |
| A11-05 | Medio | ✅ Corregido | Arriendo de 600 s con dueño; solo el dueño cierra |
| A11-06 | Medio | ✅ Corregido | La autorización debe incluir {marca} y WhatsApp (≥ 40 caracteres); la tarjeta enlaza a la política |
| A11-07 | Medio | ✅ Parcial | Números sin autorización enmascarados en el panel y sin enlace; plazo de 180 días. Aviso de privacidad: P-39 (Andrés) |
| A11-08 | Medio | ✅ Corregido | Si la reanudación falla, aparece ▶ |
| A11-09 | Bajo | ✅ Corregido | El down de la 12 deja los permisos como en la 10; la 12 los cierra |
| A11-10 | Bajo | ✅ Corregido | Permiso de un solo uso y ligado a la huella del texto mostrado |
| A11-11 | Bajo | ✅ Corregido | `ref` solo si existe y es de la marca |
| A11-12 | Bajo | ✅ Corregido | «Ya compró» desde la fecha de la autorización |
| A11-13 | Bajo | ✅ Corregido | `?r=` se quita de la URL antes de cargar los píxeles |
| A11-14 | Bajo | ✅ Corregido | La tarjeta solo aparece si Botcake está conectado y hay flujo |
| A11-15 | Bajo | ✅ Parcial | Errores de `play()` capturados. `user-scalable=no` en el live se mantiene (decisión de Andrés D-51) |

Pruebas: 97/97 en base aislada (dos corridas seguidas); `db-local check` 24/24 denegados.
