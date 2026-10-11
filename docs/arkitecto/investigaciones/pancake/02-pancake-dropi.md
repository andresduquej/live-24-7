# Pancake POS ↔ DROPi: cómo despachar por Dropi un pedido que entra a Pancake

Fecha: 2026-10-11. Solo fuentes públicas, sin cuentas ni llamadas autenticadas.
Etiquetas: **CONFIRMADO** (con URL) / **PROBABLE** (inferencia razonada) / **DESCONOCIDO**.

---

## TL;DR

1. **Existe una integración nativa Pancake POS ↔ Dropi.** Se configura en Pancake POS → Configuración → Canales de venta → Dropi (nombre de cuenta + Token + país). El token sale de Dropi → "Mis integraciones" → Agregar, con el tipo **Pancake**. CONFIRMADO en la documentación de Pancake y en la página de integraciones de Dropi.
2. **No queda clara la dirección del flujo de pedidos:**
   - La documentación de Webcake (2024-09) dice: *"Al crear un pedido en el POS, puede agregar productos Dropi al pedido. El pedido se sincronizará con Dropi"* (POS → Dropi). Así funcionaría lo que Andrés necesita.
   - La documentación actual de POS dice: *"los pedidos de Dropi se sincronizan automáticamente con POS"* (Dropi → POS).
   - Ninguna documenta que **el estado de la guía o el número de guía vuelvan a POS**. Eso es DESCONOCIDO y hay que probarlo con un pedido real.
3. **Pancake POS no tiene integración nativa con transportadoras colombianas** (Servientrega, Inter, Coordinadora, Envía, TCC). Los mercados de transportadoras que lista son solo de Asia. Para Colombia, la logística entra como "canal de venta": Dropi, Effi y HOKO.
4. **Alternativa nativa documentada en sentido POS → logística: Effi.** Su página dice explícitamente *"One-way order push (POS → Effi)"*.
5. **Puente propio (Pancake webhook/API → servicio → Dropi Integrations API):** técnicamente es viable. Hay un Swagger público con `POST /integrations/orders/myorders` y un campo `webhook` en la tienda de integración. Pero Dropi aprueba el acceso **a discreción**, por correo a TI, y **filtra por IP** (requiere IP fija). Coincide con el 401 que vimos en Live 24-7.

---

## 1) Pancake POS: Dropi y transportadoras en Colombia

| Afirmación | Estado | Fuente |
|---|---|---|
| Dropi aparece como canal de venta en Pancake POS ("Colombia y México — Plataforma de dropshipping"), junto a HOKO (Colombia) y Effi (Colombia, fulfillment). Para que aparezcan, el país del negocio debe ser Colombia. | CONFIRMADO | https://docs.pancake.biz/pos/st-f2/st-p4/st-s1?lang=es |
| HOKO, Dropi y Effi se autentican con Token o API Key, no con OAuth. | CONFIRMADO | misma URL |
| Pasos para conectar Dropi: (1) Dropi → Mis integraciones → Agregar → nombre de la tienda + tipo **Pancake** → Crear; (2) copiar el **Token ID**; (3) POS → Configuración → Canales de ventas → Dropi → Agregar conexión; (4) nombre de cuenta + Token → Aceptar. | CONFIRMADO | https://docs.pancake.biz/pos/st-f2/st-p4/st-s1/st-ss7?lang=es · EN: https://docs.pancake.biz/pos/st-f2/st-p4/st-s1/st-ss9?lang=en |
| La documentación de POS describe el flujo como **"los pedidos de Dropi se sincronizan automáticamente con POS"**. Pasos siguientes: vincular productos y elegir el almacén. | CONFIRMADO (texto literal) | mismas URLs |
| La documentación de Webcake describe el flujo así: *"POS se conecta con Dropi. Al crear un pedido en el POS, puede agregar productos Dropi al pedido. El pedido se sincronizará con Dropi."* Al conectar, se crea automáticamente un almacén "Dropi API" en POS. Los pedidos de Webcake con productos Dropi pasan a POS y de POS a Dropi. Países: CO, PY, EC, MX, CL, PE. Las capturas son de 2024-09-18 y muestran el modal "CONFIGURE SYNC DROPI" (Account name, Token, Country=Colombia). | CONFIRMADO | https://docs.pancake.biz/webcake/st-f6/st-p1/st-s14/st-ss1?lang=es · capturas: https://statics.pancake.vn/pancake-docs/2024/9/18/image7a883a47-03b9-4473-bc41-b1c646c07cab.png , https://statics.pancake.vn/pancake-docs/2024/9/18/image4be3799a-1cf0-4b79-877b-f077b44d6c92.png |
| Conclusión sobre la dirección: probablemente funciona en **ambos sentidos** o en **POS → Dropi para productos del almacén "Dropi API"**. La documentación de POS se queda corta. La condición práctica sería que el producto del pedido sea un producto Dropi, del catálogo o vinculado, en el almacén Dropi. | PROBABLE | inferencia a partir de las dos URLs anteriores |
| Regreso del estado o número de guía de Dropi a Pancake | DESCONOCIDO | no está documentado en ninguna de las dos |
| La sección "Gestión de envíos → Conectar con un transportista" de POS lista solo Vietnam, Filipinas, Indonesia, Malasia, Tailandia y Laos. No hay transportadoras colombianas. | CONFIRMADO | https://docs.pancake.biz/pos/st-f2/st-p5/st-s1?lang=es |
| Effi (Colombia): envío **unidireccional POS → Effi** para fulfillment. Usa el plugin Webhook/API de POS más la API key de Effi. La vinculación de productos se hace en Effi. El almacén debe estar en Colombia. | CONFIRMADO | https://docs.pancake.biz/pos/st-f2/st-p4/st-s1/st-ss12?lang=en |
| HOKO: solo sincroniza pedidos HOKO → POS, con login de HOKO. | CONFIRMADO | https://docs.pancake.biz/pos/st-f2/st-p4/st-s1/st-ss8?lang=en |
| POS tiene un plugin "Webhook/API" (Configuración → Conexión de terceros) y una Open API (`https://pos.pages.fm/api/v1`) con estados de pedido documentados. Sirve para montar un puente propio. | CONFIRMADO | https://docs.pancake.biz/pos/st-f2/st-p4/st-s1/st-ss12?lang=en · https://docs.pancake.biz/pos/api/ · https://docs.pancake.biz/pos/st-f13/st-p3?lang=en |

## 2) Dropi: integraciones nativas

| Afirmación | Estado | Fuente |
|---|---|---|
| La página oficial de integraciones de Dropi Colombia lista en "Plataformas ecommerce" a Shopify, WooCommerce, Tiendanube y un logo de **Pancake**. En otras categorías incluye Chatea Pro, ChatCenter, EZ StockPro, Scalefy, Mastertools, Cubiko y Fénix Ventures. | CONFIRMADO | https://dropi.co/integraciones/ |
| Shopify: apps oficiales de Dropi en la Shopify App Store (Dropify / Dropify PRO), con importación de productos y sincronización de pedidos. | CONFIRMADO | https://apps.shopify.com/partners/dropi2?locale=es · https://apps.shopify.com/dropi-pro |
| WooCommerce: plugin oficial `wc-dropi-integration` ("Dropify"), con un token creado en Dropi → Mis integraciones → tipo WooCommerce. | CONFIRMADO | https://mcodform.com/blog/como-sincronizar-dropi-con-woocommerce-y-ventana-modal-correctamente/ · https://4dimntion.com/notas/por-que-dropi-te-bloquea-por-ip |
| Mecanismo común: Dropi → "Mis integraciones" → crear una integración de tipo X → token largo que usa la plataforma externa. | CONFIRMADO | docs de Pancake arriba + mcodform |
| Hay una alianza comercial Dropi + Pancake en ventas en vivo ("LiveCake"): evento conjunto el 11 de agosto (2026) con Mauricio Cuevas. Dropi publicó *"Las ventas en vivo tienen un 85% más de probabilidad de ser entregadas"* junto a Pancake. | CONFIRMADO | https://www.instagram.com/reel/DbtBcwKiACa/ · https://www.facebook.com/dropi.oficial/videos/las-ventas-en-vivo-tienen-un-85-m%C3%A1s-de-probabilidad-de-ser-entregadas-con-%C3%A9xito-/1383754166661966/ |

## 3) API de Dropi (Integrations API)

| Afirmación | Estado | Fuente |
|---|---|---|
| Swagger público "Dropi Integrations API" 1.0.0 (OAS 3.0). Spec en `/docs/integrations?integrations-api-docs.json`. Copia local: `_dropi_integrations_openapi.json` en esta carpeta. | CONFIRMADO | https://api.dropi.co/integrations/documentation |
| Autenticación: (a) `POST /integrations/login` devuelve un JWT temporal; (b) `POST /integrations/shops/store` con Bearer crea la "tienda de integración" (`name`, `url`, `email`, `shop_type`; opcionales `webhook`, `update_shipping_guide`, `change_status_pendiente`) y devuelve un token de **muy larga duración**; (c) el resto de llamadas usan el header `dropi-integration-key`. | CONFIRMADO | spec anterior |
| Pedidos: `POST /integrations/orders/myorders` (obligatorios `client_name`, `client_phone`, `client_address`, `city_id`, `products[{product_id, quantity, price}]`; opcionales `payment_method:"CONTRAENTREGA"`, `neighborhood`, `observations`). También `GET`/`PUT /orders/myorders/{id}` y `GET /orders/myorderbyguide/{guide}`. | CONFIRMADO | spec anterior |
| Endpoints auxiliares: cotización por transportadora (`/orders/cotizaEnvioTransportadoraV2`), transportadoras (`/distribution_companies`), departamentos y ciudades (`/department/all/with-cities`), cobertura (`/city/coverage/v2`), bodegas, pick-ups y productos. | CONFIRMADO | spec anterior |
| Webhooks de estado de guía: el spec solo tiene el campo `webhook` (URL) y el booleano `update_shipping_guide` al crear la tienda. **El payload ni los eventos están documentados.** La alternativa segura es hacer polling de `GET /orders/myorders/{id}` o de `myorderbyguide`. | CONFIRMADO (campo) / DESCONOCIDO (payload) | spec anterior |
| **Acceso restringido**: un PDF oficial ("INTEGRATIONS: CORE DROPI") pide solicitar el acceso a TI con dominio, **IP desde donde se consumirá**, datos personales y proyección de uso. Lo aprueban "si aplica" (discrecional). `shop_type` lo asigna TI. Prohíbe pedir credenciales de usuarios de Dropi desde plataformas externas, con bloqueo definitivo como sanción. Contacto: `soporteti@dropi.co`. | CONFIRMADO (según la cita de terceros del PDF) | https://es.scribd.com/document/804372978/Integrations-Core-Dropi-2 · análisis: https://4dimntion.com/notas/por-que-dropi-te-bloquea-por-ip |
| La API responde `401 {"message":"Access denied","ip":"x.x.x.x"}` igual con token inválido que con IP no autorizada. Hace falta IP de salida **fija**; serverless falla de forma intermitente. Coincide con el 401 que vimos en Live 24-7. | CONFIRMADO (fuente de terceros, medido 2026-09-13) | https://4dimntion.com/notas/por-que-dropi-te-bloquea-por-ip |
| Terceros que ya integran vía API (Lumy, Ecomdrop connector, dropi-mcp-server) lo hacen con el token de un **tipo de integración ya aprobado** (por ejemplo "EcomDropTV"), no con una API abierta. | CONFIRMADO | https://www.lumy.casa/integraciones/dropi · https://mintlify.com/Mercaline2024/Ecomdrop-ia-connector-2/configuration/store-settings · https://lobehub.com/es/mcp/ignxtz-dropi-mcp-server |

## 4) Puente propio o herramientas no-code

- **Make, Zapier y n8n no tienen un conector oficial de Dropi.** No apareció ninguno en las búsquedas (DESCONOCIDO / PROBABLE que no exista). Habría que usar un nodo HTTP contra la Integrations API, con los mismos requisitos: token aprobado + IP fija. Make y Zapier salen desde IPs compartidas o variables, así que es **PROBABLE que fallen con el whitelist**. n8n autoalojado en un VPS con IP fija sí podría funcionar.
- Hay un hilo en el grupo de Facebook "n8n en Español" que pregunta si la integración API con Dropi "ya la tumbaron". No se pudo leer (bloqueo de Facebook). https://www.facebook.com/groups/n8nes/posts/1252209140288211/
- **Diseño del puente (solo si la nativa no sirve):**
  1. Webhook o Open API de Pancake POS (pedido confirmado).
  2. Servicio en un VPS con IP fija: mapea la ciudad al `city_id` de Dropi, el producto al `product_id` y usa `CONTRAENTREGA`.
  3. `POST /integrations/orders/myorders`.
  4. Recibe el `webhook` de Dropi o hace polling y actualiza estado y guía en Pancake vía Open API.
- **Riesgos:** aprobación discrecional de Dropi; IP fija (costo del VPS o de un proxy); payload del webhook sin documentar; mapeo de ciudades y variantes; posible bloqueo si se usan credenciales de usuario en lugar de un token de integración. **Alternativa más barata:** usar un integrador ya aprobado como Lumy (de pago).

## 5) Comunidad

| Hallazgo | Estado | Fuente |
|---|---|---|
| Video "✅Integración oficial de Dropi y Pancake" de Mauricio Cuevas, publicado el 2024-09-04, de unos 96 minutos y 1,6 mil vistas. No vi su contenido. | CONFIRMADO (existencia) | https://www.youtube.com/watch?v=vNW27fqW9K8 |
| Webinar o evento LiveCake Dropi + Pancake orientado a ventas en vivo contra entrega. | CONFIRMADO | https://www.instagram.com/reel/DbtBcwKiACa/ |
| Reseñas de usuarios sobre si la integración nativa empuja pedidos POS → Dropi y devuelve la guía | DESCONOCIDO | no se encontraron reseñas públicas |

---

## Opciones y viabilidad

| # | Opción | Viabilidad | Comentario |
|---|---|---|---|
| A | **Integración nativa POS ↔ Dropi** (Canales de venta → Dropi, token de tipo "Pancake") | **Alta (lo primero que hay que probar)** | Sin código, oficial por ambos lados. Hay que verificar con un pedido de prueba: (1) que un pedido creado en POS con un producto del almacén "Dropi API" aparezca en Dropi; (2) si la guía o el estado vuelven a POS. |
| B | Webcake Landing → POS → Dropi | Alta, pero no aplica a lives | Es el flujo documentado POS → Dropi. Confirma que el empuje existe. |
| C | Puente propio (webhook o API de Pancake → VPS con IP fija → Dropi Integrations API) | Media-baja | Requiere aprobación de TI de Dropi, IP fija y mantenimiento. Solo tiene sentido si A no devuelve la guía. |
| D | Integrador aprobado como Lumy, con Pancake vía API o webhook | Media | Ya resuelve guía y estado con Dropi. Habría que confirmar si recibe pedidos de Pancake (DESCONOCIDO) y cuánto cuesta. |
| E | Make o Zapier directo a la API de Dropi | Baja | Sin conector oficial e IP variable frente al whitelist. |
| F | Effi en lugar de Dropi (POS → Effi nativo) | Alta técnicamente | Documentado como POS → Effi. Cambia de proveedor logístico; solo vale si Dropi no encaja. |

### Prueba recomendada (sin código)
1. En POS → Tienda, poner el país del negocio = Colombia.
2. En Dropi → Mis integraciones → Agregar → tipo "Pancake" → copiar el Token.
3. En POS → Configuración → Canales de venta → Dropi → Agregar conexión.
4. Revisar que se creó el almacén "Dropi API" y vincular 1 producto.
5. Crear un pedido de prueba en POS (contra entrega) con ese producto y ver si aparece en Dropi.
6. Cuando Dropi genere la guía, revisar si el número de guía o el estado aparecen en el pedido de POS.
7. Si no aparecen, preguntar a soporte de Pancake Latam y de Dropi. Referencia: el video de Mauricio Cuevas.
