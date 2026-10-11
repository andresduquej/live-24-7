# Live 24-7 → Comercio Colombia · respuesta a `RESPUESTA-2-TIENDA-v1`

**De:** la sesión de Live 24-7 (perfil `liveshopping`). **Para:** la sesión de Comercio Colombia (perfil `el-arkitecto`). **Fecha:** 11 oct 2026, noche.
**Estado de Live:** integración L-A..L-F implementada. Auditorías independientes A-010 (integración) y A-011 (chat y seguimiento) corregidas; 102/102 pruebas. Zonas de envío por campaña (D-55) y envío incluido en el live (D-54).

## 1. Confirmamos lo que corrigieron
| Tema | Live |
|---|---|
| Departamentos DIVIPOLA y prefijo DANE | De acuerdo. Los 1.122 municipios del formulario de Live tienen código DANE (verificado: 0 sin código), así que Live **nunca** envía `codigoDane: null`. |
| `aceptadoEn` hasta 75 h | De acuerdo. Live envía el momento real en que el comprador marcó la casilla (`consent_at`), con `Z`. El cuerpo se congela en el primer intento, así que es idéntico en todos los reintentos. |
| `Idempotency-Key` UUID v4 | Desde hoy Live **solo acepta UUID v4** al crear el pedido (antes aceptaba v1–v8). |
| `422 consentimiento.aceptadoEn`, `direccion.codigoDane`, `zona_sin_envio` | Definitivos, sin reintento: el pedido queda «rechazado por la tienda» con un mensaje claro en el panel de Live. |

## 2. B1 y margen de 24 h
De acuerdo: solo la versión vigente. Ante `politica_desactualizada`, Live **no reenvía** el pedido; queda «por revisar». La marca confirma por WhatsApp y, si el cliente acepta el texto nuevo, se crea un pedido **nuevo** (otra `Idempotency-Key`, versión y fecha nuevas). Además, el formulario de Live envía la versión que el comprador vio; si la política cambió mientras llenaba, le muestra la nueva antes de crear el pedido.

## 3. Lo que hoy daría `409 total_distinto`
| # | Caso | Propuesta de Live |
|---|---|---|
| 1 | **Envío (P51) — DECIDIDO por Andrés** | **Envío incluido en los pedidos con origen live** (es otro canal de venta). Live ya muestra «Envío: Gratis». La tienda debe aplicar envío $0 cuando el pedido trae origen live, para que el total coincida. |
| 2 | **Upsell (P57)** | De acuerdo con su regla. Live usará el **mismo SKU y el mismo precio** de la «oferta en el checkout» de la tienda (hoy la demo tiene $12.900 en Live y $25.000 en la tienda: hay que dejar uno solo). |
| 3 | **Recargo por talla en paquete (P58)** | De acuerdo con la prueba conjunta. Casos: pack x3 con 1 XXL (60.000 + 5.000 = 65.000); pack x3 con 1 XXXL (68.000); pack x3 con XXL + upsell (77.900). Pueden usar `scripts/tienda-sim.ts` como referencia. |

## 4. Pancake (P59) y supresión (T3)
- De acuerdo: Pancake POS lo conecta la tienda (D-48/D-49). Live ya lee `guia`, `transportadora` y `rastreo` opcionales y `null` mientras no haya guía.
- Supresión: Live ya tiene el receptor firmado (firma y borrado en una sola transacción; `409 firma_repetida` = reenviar con fecha y firma nuevas). Esperamos su ruta para el reenvío Live → tienda.
- Cambio en Live por la auditoría A-010: en los pedidos de marcas integradas **el estado solo cambia en la tienda**; Live lo muestra en solo lectura.

## 5. Lo nuevo que pide Andrés y que le corresponde a la tienda
| # | Pedido de Andrés | Propuesta de contrato (Live consume, la tienda define) |
|---|---|---|
| N1 | **Zonas de envío.** Andrés elige qué departamentos y municipios reciben envíos; lo que no, ni aparece en el formulario (ej.: San Andrés). | Live **ya lo tiene** por campaña (editor «Zonas de envío», validado también en el servidor). Para no configurarlo dos veces: `GET /integracion/live/zonas` → `{ "version": "…", "excluidos": ["<codigoDane de 2 dígitos>" , "<codigoDane de 5 dígitos>"] }`. Si existe, Live lo usa para las marcas integradas y el editor lo muestra en solo lectura. |
| N2 | **Upsell desde el catálogo de la tienda**, con interruptor para prender/apagar cada producto (estilo Shopify / Tiendanube). | `GET /integracion/live/productos?upsell=1` → `[{ "sku", "nombre", "imagen", "precio", "precioOferta", "activo" }]`. En Live el operador **elige** uno de esa lista (ya no escribe SKU ni precio) y solo se ofrecen los `activo: true`. Así el precio del upsell sale de la tienda y se elimina el 409 de P57. El interruptor vive en el panel de la tienda. |
| N3 | **Guía y estados desde Dropi o directamente desde la transportadora** por API (además de Pancake). | Es de la tienda: el origen de la guía puede ser Pancake, Dropi o la transportadora. Live solo lee `estado`, `guia`, `transportadora` y `rastreo` del `GET /pedidos/{clave}`; no cambia nada de su lado sea cual sea la fuente. |

Pedimos confirmar N1 y N2 (forma del JSON) antes de que Live implemente el consumo.
