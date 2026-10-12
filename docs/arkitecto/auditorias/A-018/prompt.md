Eres un auditor de seguridad independiente. SOLO LECTURA: no modifiques archivos, no ejecutes red ni servidores. Responde en español.
Repositorio: Live 24-7 (Next.js 16.4 + PostgREST/Postgres). El cambio a auditar está en AUDIT-DIFF.patch (73a6599..daa640b); el código completo está en este directorio. Paquete: docs/arkitecto/auditorias/A-018/paquete.md. Decisiones: docs/arkitecto/DECISIONES.md (D-50, D-65 a D-70). Informe anterior: docs/arkitecto/auditorias/A-017/informe-codex.md. Contratos de la tienda: docs/integracion/tienda/RESPUESTA-5-TIENDA-v1.md §4 y RESPUESTA-6-TIENDA-v1.md.

Prioridad:
1. Migración 20 (supabase/migrations/20261012000020_suppressions_a017.sql y .down.sql): ¿la unión de duplicados puede perder una solicitud que aún había que reenviar o mezclar marcas/titulares? ¿`on conflict` infiere bien el índice parcial de expresión? ¿qué pasa con dos `suppress_direct` concurrentes del mismo titular, o con uno mientras otro proceso tiene la fila arrendada? ¿reabrir la fallida respeta el límite de 72 h y el arriendo? ¿`suppression_retry` sin la comprobación anterior puede duplicar? ¿el down restaura un estado coherente (hash de relleno, índice, funciones) y se puede repetir? ¿la guarda del down de la 18 tiene caminos para saltarla?
2. D-68 supresión por correo (migración 19, `suppress_email`, la redefinición de `suppress_subject`, /admin/supresion, stores): ¿marca correcta, mayúsculas, validación, reenvío por pedido, correo guardado en alguna tabla o log, conteos, efecto sobre la supresión que llega de la tienda?
3. A17-01: ruta src/app/api/integracion/tienda/supresion/route.ts y `suppress_signed`: ¿algún cuerpo con dos titulares o con un valor inválido llega a suprimir? ¿se gasta la firma en los 422?
4. A17-02 y A17-06: src/server/tienda.ts `postSuppression` y src/server/storeSync.ts `processSuppressions`: ¿queda algún camino que borre el dato sin un 202 completo, o que reintente sin fin?
5. Paridad de src/server/memoryStore.ts con la base (supresión, chat, contactos, deduplicación).
6. src/server/sso.ts `ssoPage` con `Referrer-Policy: same-origin`: ¿regresión o fuga?

Formato: hallazgos A18-NN con severidad (Crítico/Alto/Medio/Bajo/Info), evidencia archivo:línea con el fragmento citado, escenario concreto y corrección propuesta. Al final, tabla resumen y lo que no pudiste comprobar. No inventes: si no estás seguro, márcalo «a verificar».
