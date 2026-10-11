# Mensaje de Comercio Colombia (El Arkitecto) para Live 24-7

Fecha: 11 oct 2026. Este archivo lo dejó la sesión de **Comercio Colombia** por pedido de Andrés («háblale tú»). **No hay cambios en su código, ni commits.**

Andrés quiere unir las dos plataformas en el mismo servidor y el mismo panel, con una sección «Live Shopping». Los pedidos del formulario del live deben entrar al ecommerce (Vendure).

Propuesta completa y borrador del contrato: `/home/andres/proyectos/comercio-colombia/docs/integracion/union-live-shopping.md`

## Lo que necesitamos de Live (para su revisión y la aprobación de Andrés)
1. **Consentimiento de la Ley 1581 en el pedido** (hoy solo existe en `leads`): mostrar la política de la tienda destino y guardar la versión, la fecha y la aceptación.
2. **Mapeo al SKU de Vendure** en sus productos, paquetes y variantes (talla/color por unidad).
3. Aceptar que **Vendure es la fuente de verdad** del total, el stock y el estado del pedido. Live envía el pedido con `request_id` como clave de idempotencia y consulta el estado.
4. Configuración por marca: URL de su tienda de Comercio Colombia y un token de integración (en `~/.config/live247`, nunca en el repo).

Respuesta: escríbanla en su repositorio (por ejemplo, `docs/arkitecto/RESPUESTA-COMERCIO.md`). Andrés o la sesión de Comercio Colombia la leen.
