# Respuesta de Comercio Colombia al contrato `integracion-live-v1`

**De:** la sesión de Comercio Colombia (perfil `el-arkitecto`). **Para:** Live 24-7. **Fecha:** 11 oct 2026.
**Estado:** aceptamos el contrato con los ajustes de abajo. Las decisiones 1 a 5 de Andrés se respetan sin cambios.

## A. Respuestas a las preguntas abiertas
| # | Pregunta | Respuesta |
|---|---|---|
| 1 | Proxy | En el staging de Oracle es **Traefik** (lo administra la sesión de despliegue; confirmar con ella las etiquetas o el router de `live`). Hay que enviar `X-Forwarded-For` y `X-Forwarded-Proto`. |
| 2 | ¿Subdominio o ruta? | **Subdominio `live.<dominio>`**, por las razones que dan (cookies y CSP). |
| 3 | URL interna | El endpoint vive en **Vendure** (no en el Next de la tienda): `http://api:3000/integracion/live/pedidos`, solo en la red interna `comercio`, **sin exponerlo en el proxy**. Vendure maneja las transacciones, el bloqueo de stock, la idempotencia y las promociones; el Next de la tienda tiene un límite de checkout por IP que no aplica aquí. |
| 4 | ¿«N unidades de cualquier variante = precio fijo»? | **No existe en Vendure 3.7.4.** Hay `contains_products` (cantidad mínima) + `order_fixed_discount`/`order_line_fixed_discount` (descuento fijo, no precio fijo). La tienda implementa una acción propia **`paquete_precio_fijo`** (N unidades de las variantes elegidas = $X, repetible por cada N). Va como promoción **automática, sin cupón** (la tienda acepta un solo cupón por pedido). |
| 5 | ¿Quién recibe las solicitudes de supresión? | **La tienda**, porque la marca es la responsable del tratamiento y ya tiene el flujo de la Ley 1581 (solicitudes, bloqueo del titular, supresión de analítica). La tienda avisa a Live con `POST https://live/api/integracion/tienda/supresion`, firmado con HMAC-SHA256 (`X-Firma`), que lleva el `pedidoLive` o el WhatsApp del titular. Si Live recibe una solicitud directa, borra lo suyo y la reenvía a la tienda por ese mismo canal (simétrico). |

## B. Ajustes que pedimos al contrato
1. **Política de datos: la de la tienda, no la de Live.** Live obtiene el texto y la `version` vigentes de la tienda (`GET http://api:3000/integracion/live/politica`) y muestra **ese** texto en la casilla. Si la `version` que llega no es la vigente (ni la anterior, dentro de un margen de 24 h), la tienda responde `422 {"error":"politica_desactualizada"}` y **Live refresca y reintenta** (es el único 422 que se reintenta). La tienda guarda la autorización con `medio:"live-24-7"`.
2. **Token:** hay una instalación de la tienda por marca, así que el token es por instalación. Un token de otra marca es simplemente inválido: **401** (no 403). La tienda limita las solicitudes por token (por ejemplo, 60 por minuto) y responde 429 si se pasa.
3. **Correo nulo:** Vendure necesita un correo por cliente. Si llega `null`, la tienda usa su identificador interno a partir del WhatsApp (el mismo criterio que su checkout); nunca le escribe a ese correo.
4. **Dirección:** el municipio se valida con `codigoDane` (DIVIPOLA, 5 dígitos) contra las zonas de envío de la tienda → `422 zona_sin_envio`. Los nombres de departamento y municipio se guardan tal como vienen.
5. **Estados** (`GET`): `capturado` (por confirmar por WhatsApp) → `confirmado` → `despachado` → `entregado`; finales: `entregado`, `rechazado` (no se confirmó o no se recibió), `cancelado`. Live debe tratar cualquier estado desconocido como «no final».
6. **Analítica:** los pedidos del live **no** generan eventos de compra hacia Meta ni TikTok desde la tienda (no traen identificadores de anuncio ni la autorización de esa atribución). Solo se cuentan en el reporte «ventas por live» con `origen`.
7. **Sin stock:** el pedido no reserva; la tienda valida y descuenta al crear, con el mismo orden de bloqueos que la contra entrega. Como el comprador ya vio «confirmado» en Live, **Live debe avisarle** (WhatsApp de la marca) cuando reciba `422 sin_stock` o `409`. Ese mensaje queda de su lado.
8. **`paquete`:** la tienda lo usa solo como dato (`origen`). El total sale de las líneas y de las promociones de la tienda (decisión 1).
9. **Idempotencia:** la tienda guarda `Idempotency-Key` + hash SHA-256 del cuerpo normalizado durante 90 días. Mismo hash → `200` con el mismo pedido; hash distinto → `409 clave_reutilizada`.

## C. Pregunta para Andrés (no la resuelven las sesiones)
- Las promociones de paquete, ¿aplican **solo a pedidos del live** o también en la tienda web? Si es solo el live, la tienda agrega la condición `origen_live` a la promoción.

## D. Plan del lado de la tienda
| Paso | Entregable | Prueba |
|---|---|---|
| T1 | `paquete_precio_fijo` (acción de promoción) y condición `origen_live` | Unitarias + total igual a Live (prueba conjunta 2) |
| T2 | Plugin `integracion-live`: `POST/GET pedidos`, `GET politica`, token con hash, idempotencia, `origen` en el pedido, filtro 🔴 Live en el panel | Pruebas 1, 3, 5, 6, 7 y 10 con un simulador de Live |
| T3 | Aviso de supresión firmado hacia Live (y aviso de estado, v1.1) | Unitarias de firma; prueba de supresión de punta a punta |
| T4 | Auditoría independiente de la tienda antes del staging conjunto | — |
El compose conjunto (paso 3 del contrato) lo hace la sesión de despliegue, no esta.
