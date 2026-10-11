# Evaluación de A-002 (sobre d2f176f)

El informe del auditor quedó truncado: el proceso terminó antes de entregarlo completo. Se recuperó solo el resumen y el primer hallazgo:
- 0 críticos, 0 altos, 3 medios, 5 bajos y varios informativos.
- Comprobado por el auditor: el panel resiste CSRF y el acceso sin sesión; `save_campaign` impide reasignar un producto de otra marca.
- Evidencia de concurrencia (intento previo): 20 peticiones simultáneas con máximo 5 → exactamente 5 permitidas.

| ID | Sev. | Decisión | Acción |
|---|---|---|---|
| N-01 | medio | ✅ Aceptado como comportamiento previsto + aviso | Editar la marca o el producto afecta a todas sus campañas, que es lo deseado para nombre, WhatsApp y precio. Los pedidos guardan su precio. El editor lo advierte |
| (propio) | medio | ✅ Corregido | Las URL de video y portada se limitan a los dominios de Mux permitidos por la CSP |
| Resto (2 medios, 5 bajos) | — | ⏳ Desconocidos | Nueva ronda A-003 con alcance reducido |
