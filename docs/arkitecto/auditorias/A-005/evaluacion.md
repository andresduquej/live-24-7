# Evaluación de A-005 (fase de métricas, sobre 4d75e75)

| ID | Sev. | Estado | Corrección | Evidencia |
|---|---|---|---|---|
| M-01/M-07 | Alta | ✅ Mitigada | La sesión de medición la emite el servidor: cookie `lv_s` HttpOnly firmada con HMAC, de 12 h, solo para /api/eventos. Sin sesión válida, todo evento que no sea `view` se descarta. Sesiones nuevas: 60 por IP cada 10 min. Minutos: solo sesiones con `play`, con un tope por sesión de tiempo real transcurrido + 60 s | curl: 20 eventos sin cookie → 0 guardados; cookie falsificada → 0; navegador real: sesión completa (view, play, watch 30+6, store_click). Pruebas: firma, id inventado, vencida; 20×60 s de un bot → 60 s |
| M-02 | Media | ✅ | Índice que cubre la consulta por `created_at` + caché de 60 s por periodo en el panel | 1 M eventos sintéticos: 1 d 0,26 s · 7 d 1,2 s · 90 d 2,7 s (antes 3,5–4,1 s). Con la caché, a lo sumo una consulta por minuto y periodo |
| M-03 | Baja | ✅ | Migración idempotente; restricciones NOT VALID + VALIDATE | aplicada dos veces sin error |
| M-04 | Baja | ✅ | La reversión MUEVE los `watch` a `events_watch_backup`; la restauración está documentada | down → up → restaurado 1/1 |
| M-05 | Baja | ✅ | `Object.hasOwn(RANGES, r)` | código |
| M-06 | Baja | ✅ | Etiqueta "suma de sesiones por campaña" | código |
| M-08 | Baja | ✅ | La prueba borra sus datos | código |

Límite que se mantiene: una métrica anónima no puede blindarse del todo contra bots que rotan IP reales. Inflar visitas está acotado a 60 sesiones/IP/10 min y los minutos, al tiempo real. Si la volumetría crece por encima de unos 250 mil eventos al mes, conviene pasar a agregados diarios (P-24).
