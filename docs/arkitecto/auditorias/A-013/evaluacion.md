# A-013 · Evaluación y correcciones (vitrina D-56, correcciones A-012, resumen D-58, P-47; commit auditado 1b2d89a)

Auditor independiente: 10 hallazgos (0 críticos, 0 altos, 6 medios, 4 bajos). Sin migración nueva. D-59 (dominios) quedó fuera de su alcance → auditoría aparte.

| # | Sev. | Decisión | Cómo |
|---|---|---|---|
| A13-01 | Medio | ✅ Corregido | El reintento se busca ANTES de las comprobaciones y compara también nombre, teléfono, dirección, complemento y correo. HTTP: igual → 200, otro nombre → 409 |
| A13-02 | Bajo | ✅ Corregido | Desaparece el chequeo con el signo invertido (lo reemplaza A13-01, que descuenta el upsell bien) |
| A13-03 | Bajo | ✅ Corregido | El barrido y el envío no incluyen pedidos suprimidos, cancelados ni rechazados. ⚠️ Sin navegador (UA) Meta puede descartar el evento: se acepta (no se guarda el UA) |
| A13-04 | Medio | ✅ Corregido | Solo `AAAA-MM-DD` (no cambia al re-codificarse); parámetros desconocidos o fechas imposibles → 422. Con hora → 401 (firma), documentado |
| A13-05 | Medio | ✅ Corregido | Días en hora de Colombia, «hasta» incluido. HTTP: 11 oct → 05:00Z a 05:00Z del 12 |
| A13-06 | Medio | ✅ Corregido | El foco va al título una sola vez. Navegador: al pasar a «Enviar mi pedido por WhatsApp», a los 1,5 s sigue ahí |
| A13-07 | Medio | ✅ Parcial · ⏳ Andrés | Texto por defecto sin prometer cambio de precio; la cuenta no se reinicia en otra pestaña (24 h). Riesgo Ley 1480 si la marca escribe «el precio termina»: decisión de Andrés (D-33) |
| A13-08 | Bajo | ✅ Corregido | Galería también en flujo compacto, producto simple y `/t` |
| A13-09 | Bajo | ✅ Corregido | Marca integrada: sin la versión de la política que vio → 409 (antes se aceptaba si faltaba). Orden de comprobaciones: A13-01 |
| A13-10 | Bajo | ✅ Corregido | Validación con marca de 80 caracteres (prueba de regresión) |

Pruebas: 111/111 en base aislada.
