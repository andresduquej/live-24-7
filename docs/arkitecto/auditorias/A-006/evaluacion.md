# Evaluación de A-006 (verificación de A-005, sobre f09f5c3)

| ID | Sev. | Estado | Corrección | Evidencia |
|---|---|---|---|---|
| A6-05 | Media | ✅ | La campaña se comprueba ANTES de gastar el cupo de sesiones | 70 `view` a un slug falso → el espectador real sigue recibiendo su cookie |
| A6-13 | Media | ✅ | El primer `view` se reintenta hasta 3 veces (0/1/3 s) con keepalive | código; navegador: sesión completa |
| A6-04 | Media | ✅ Parcial + riesgo aceptado | En el embudo solo cuentan las sesiones que abrieron ESA campaña. Una cookie de otra campaña ya no suma. Se acepta como residual: con 60 sesiones por IP cada 10 min sigue siendo posible inflar algo, porque una métrica anónima no se blinda del todo | prueba: el clic de una sesión sin `view` no cuenta |
| A6-06 | Baja | ✅ | `Secure` solo en HTTPS o con APP_ORIGIN https | curl en http local: sin Secure |
| A6-11 | Baja | ✅ | Las pruebas del editor borran sus datos | después de `npm test`: 1 campaña (la semilla) |
| A6-02 | Baja | ✅ Ya cubierto | En producción no se arranca sin IP_HASH_SALT (instrumentation.ts) | A-004 |
| A6-09 | Baja | ✅ Aceptado | El índice y VALIDATE bloquean `events` al migrar. La primera aplicación es sobre una tabla vacía. En futuras migraciones con datos: `create index concurrently` fuera de transacción | D-30 |
| A6-14 | Info | ✅ Aceptado | Visitas = navegadores únicos durante 12 h, no pestañas | etiqueta del panel |

Pruebas: 41/41. Recorrido real en Chrome: view → play → watch 30 → store_click → watch 2 en una sola sesión.
