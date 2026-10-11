# Plan nocturno 2026-10-10 (autorizado por Andrés: decisiones reversibles, solo local)

Límites: sin push, sin despliegue, sin aplicar migraciones en Supabase, sin usar datos reales, sin nuevas dependencias salvo necesidad.

| # | Tarea | Criterio de aceptación |
|---|---|---|
| N1 | Capa de datos con dos implementaciones: memoria (local) y Supabase REST (sin dependencias) | Pruebas con fetch simulado; sin claves → usa memoria |
| N2 | Pedidos idempotentes (request_id) y límite de envíos persistente | Reintento no duplica; 6.º intento → 429 |
| N3 | Eventos de medición (vista, play, fin, repetir, clic tienda, envío, WhatsApp) | Endpoint valida tipo; pruebas |
| N4 | Panel del operador: login, lista de pedidos paginada, cambio de estado, CSV | Sin sesión → redirige; CSV sin inyección de fórmulas |
| N5 | Script de subida de video a Mux (listo para cuando haya Access Token) | Sintaxis OK; no probado contra Mux (sin claves válidas) |
| N6 | Esquema SQL actualizado + semilla demo + instrucciones para aplicarlo | Revisión; no se aplica |
| N7 | Verificación: tsc, pruebas, build, navegador móvil; auditoría independiente | Evidencia en ESTADO.md |
