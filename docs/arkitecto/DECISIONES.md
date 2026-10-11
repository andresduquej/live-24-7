# Decisiones

Solo hechos confirmados por Andrés. Fecha: 2026-10-09 salvo indicación.

| ID | Decisión | Fuente |
|---|---|---|
| D-01 | El proyecto empieza desde cero; piloto en Colombia con 3 marcas. | Dossier (confirmado 2026-10-03) |
| D-02 | Hermes orquesta todo el proyecto; Orca queda fuera de ese rol. Hermes no es dependencia del producto. | Dossier |
| D-03 | Construyen solo agentes de IA coordinados por Hermes; Andrés revisa. | Cuestionario |
| D-04 | Sin fecha fija: se evalúa "cuando se pueda ver en funcionamiento". | Cuestionario |
| D-05 | Tope de infraestructura: < USD 100/mes, sin contar pauta. | Cuestionario |
| D-06 | Tráfico por pauta pagada: 1.000–5.000 visitas/mes entre las 3 marcas. | Cuestionario |
| D-07 | Marcas: tienda de bebés (ticket ~99.900 COP, % de entregas editable), citas para vehículos, restaurante. | Cuestionario |
| D-08 | Compromiso de las marcas: solo conversación verbal. | Cuestionario |
| D-09 | Análisis IA de los videos incluido en la primera versión. | Cuestionario |
| D-10 | Comentarios programados: de la marca, etiquetados como tales, con nombres personalizados. Sin contadores falsos. | Cuestionario |
| D-11 | Piloto gratis para las marcas. | Cuestionario |
| D-12 | Fin del video: aviso "El video terminó" + botón Repetir (logo de repetición) + botón Visitar tienda. | Chat |
| D-13 | La tienda es una landing del producto vinculado al live, para las 3 marcas. | Chat |
| D-14 | En la landing: opción de formulario y opción de botón de WhatsApp. | Chat |
| D-15 | Volumen: ~10 videos/mes por marca, ~20 min cada uno (≈600 min nuevos/mes). | Chat |
| D-16 | Integración con Dropi queda en pausa; no bloquea el avance del resto. | Chat |
| D-17 | Formulario común: nombres completos, teléfono, municipio, departamento, dirección, complemento y producto. Correo opcional. Pago contra entrega en el piloto; pasarelas de pago previstas como opción futura. | Cuestionario 2 |
| D-18 | Videos se conservan 6 meses y luego se borran. | Cuestionario 2 |
| D-19 | Rúbrica IA de 7 fases: gancho, demostración, oferta, objeciones, cierre, reenganche, cierre natural. | Cuestionario 2 |
| D-20 | Dominio: subdominio de andresduquelabs.com (ej. live.andresduquelabs.com). | Cuestionario 2 |
| D-21 | REQUISITOS.md aprobado como base para la arquitectura. | Cuestionario 2 |
| D-22 | El almacenamiento de video se cobra a la marca con margen (ej.: costo 5 → cobro 20; costo 20 → cobro 60). No limita el diseño. | Chat |
| D-23 | Prioridad técnica: almacenamiento y reproducción "exageradamente optimizados", más fluidos que YouTube. | Chat |
| D-24 | Video: Mux como proveedor y Mux Player como reproductor. | Chat |
| D-25 | (Arkitecto, reversible) Reproductor: `@mux/mux-video-react` + controles propios en lugar de Mux Player: −95 KB de JS. Revisión de seguridad hecha. Sustituye la parte "Mux Player" de D-24. | Medición 2026-10-10 |
| D-26 | (Arkitecto, reversible) Supabase vía REST desde el servidor, sin SDK; RLS sin políticas públicas. | ARQUITECTURA.md |
| D-27 | (Arkitecto, reversible) Panel del operador con contraseña única + sesión firmada; Supabase Auth cuando entren las marcas. | ARQUITECTURA.md |
| D-28 | (Arkitecto, reversible) HLS arranca en calidad baja-media (startLevel 1) y sube según la red. | Medición 2026-10-10 |
| D-29 | (Propuesta, decide Andrés) El panel /admin es solo del operador interno; las marcas no acceden en el piloto. A3 aplicará cuando tengan acceso. | A-001 H-04 |
| D-30 | Las migraciones existentes se pueden editar mientras Supabase real esté vacío; desde la primera aplicación, todo cambio va en una migración nueva con su `.down` | Arkitecto (reversible) | 2026-10-11 |
| D-31 | Medición con sesión emitida por el servidor (cookie técnica `lv_s`, HttpOnly, 12 h, solo /api/eventos; no identifica a la persona) | Arkitecto (reversible) | 2026-10-11 |
| D-32 | Fuente de video por campaña: Mux, URL HLS (pruebas) o **YouTube por ID**. YouTube se muestra con la interfaz propia: iframe recortado (sin título ni logo), sin interacción directa, subtítulos descargados, corte 1 s antes del final (sin sugeridos). Al guardar se comprueba con oEmbed que el video permita inserción. Riesgos aceptados por Andrés: suspensión de canal (se reemplaza el ID), posibles anuncios del canal, cambios del reproductor de YouTube, condiciones de uso de YouTube. | Andrés (2026-10-11) | 2026-10-11 |
| D-33 | Experiencia tipo live por campaña: nombre genérico del visitante («Usuario #»), saludo automático de la tienda, entradas simuladas («Usuario 976 se unió») con saludo y comentarios programados de espectadores simulados (`@Nombre` en el editor). Todo configurable. Etiqueta «Repetición» opcional, apagada por defecto. **Riesgo SIC (Ley 1480, publicidad engañosa) informado y asumido por Andrés.** | Andrés | 2026-10-11 |
| D-34 | Botón principal abajo a la izquierda (texto y acción configurables: formulario por pasos en hoja inferior, enlace en hoja o WhatsApp). Pantalla final: Volver a ver, botón principal, Tienda (URL; sin URL no aparece), Avísame, Visítanos (URL; sin URL no aparece). Las páginas externas se abren en hoja con «Abrir ↗» por si no permiten mostrarse dentro. | Andrés | 2026-10-11 |
| D-35 | «Avísame del próximo live u ofertas»: WhatsApp y/o correo con casilla de autorización (Ley 1581); se guarda el texto exacto aceptado. Lista en /admin/contactos con CSV para CRM/remarketing. | Andrés | 2026-10-11 |
| D-36 | Tras el pedido, el botón «Enviar mi pedido por WhatsApp» abre el WhatsApp de la tienda (configurado en la marca) con todos los datos del pedido; el pedido ya queda guardado en el panel antes. Envío automático sin acción del comprador requiere WhatsApp Business API (pendiente P-27). | Andrés | 2026-10-11 |
| D-37 | Paquetes y variantes por producto: tallas, colores y paquetes («3 = 60000 Pack x3»). El comprador elige paquete y talla/color por unidad (paso 1 de 3), con subtotal, descuento y total. **El servidor calcula el precio** con la configuración del producto e ignora cualquier precio del navegador; la base exige `total = unidades × precio − descuento` y una variante por unidad. Un paquete nunca puede costar más que las unidades sueltas. | Andrés (referencia ILP) | 2026-10-11 |
| D-38 | Unión con Comercio Colombia: **el total del pedido lo define el e-commerce (Vendure)**. Live envía SKU y cantidades con el total esperado; si no coincide, el pedido queda «por revisar» en Live y no se cobra otro precio. | Andrés | 2026-10-11 |
| D-39 | **Live corre en el mismo servidor que el e-commerce** (compose conjunto, red interna). Reemplaza el despliegue en Vercel de P-22 para Live. | Andrés | 2026-10-11 |
| D-40 | Por ahora **solo una marca** vende por Comercio Colombia; las demás siguen con el flujo propio de Live (pedido en el panel de Live + WhatsApp). La integración es opcional por marca. | Andrés | 2026-10-11 |
| D-41 | Los usuarios simulados (D-33) existen **solo dentro del live**; a la tienda nunca llegan ni se cuentan en su analítica. | Andrés | 2026-10-11 |
| D-42 | Formulario configurable por campaña: diseño de **dos pasos** (oferta → todos los datos) o **un solo paso** (oferta y datos abajo); se elimina el de 3 pasos. Fuente (6, servidas desde el propio dominio), colores (con control de contraste), redondeo, textos de botones, etiquetas de campos (correo y complemento se pueden ocultar). **Autorización de datos obligatoria** en el pedido (texto, versión y fecha guardados; la base la exige). **Página de gracias** propia (`/v/<slug>/gracias`) con textos editables. | Andrés | 2026-10-11 |
| D-43 | Conversiones: píxeles de **Meta, TikTok, GA4 y Google Ads** en navegador (vista, inicio del pedido, contacto, Avísame y compra con valor) y **API de conversiones del servidor** para la compra (Meta CAPI, TikTok Events API, GA4 Measurement Protocol), con el mismo `event_id` para no duplicar. IDs públicos en la campaña; tokens solo en `~/.config/live247` (`CAPI_META_<id>`, `CAPI_TIKTOK_<id>`, `MP_GA4_<id>`). Correo y teléfono solo en SHA-256. Los usuarios simulados no generan eventos. | Andrés | 2026-10-11 |
| D-44 | Checkout tipo Releasit: dos flujos — **Por pasos** (oferta → datos → upsell → página de gracias) y **Compacto** (oferta+datos → upsell → gracias en ventana emergente). 5 plantillas (Live, Boutique, Fresca, Noche, Bebés) cuyos colores, fuente y redondeo se editan después. **Upsell de 1 clic** configurable (producto, foto, precio normal/oferta, textos, cuenta regresiva 0–15 min): se suma al MISMO pedido una sola vez (función de BD atómica, permiso firmado de 15 min, precio confirmado). La conversión por servidor se envía una sola vez con el total final (capi_sent_at). Reemplaza el «layout two/one» de D-42 (compatible). | Andrés | 2026-10-11 |
| D-45 | **Recargo por talla**: en el editor «S, M, L, XL, XXL +5000, XXXL +8000». El recargo es por unidad, se suma al precio del pack y lo calcula el servidor (columna `extras_cop`; la base exige total = unidades×precio − descuento + recargos + upsell). Migración 8 con down probado. | Andrés | 2026-10-11 |
| D-46 | **En el live, el pedido completo ocurre en una ventana sobre el video** (80 % de la pantalla, el video sigue arriba y no se pausa): oferta → datos → upsell → gracias en la misma ventana; «Volver al live» la cierra y se sigue viendo. La página /gracias queda solo para la tienda (/t). | Andrés | 2026-10-11 |
| D-47 | **Contador simulado de personas viendo** (arriba a la derecha, con punto rojo): número al azar dentro de un rango editable por campaña (por defecto 120–480), que sube y baja poco a poco cada 2–5 s. Activable/desactivable. Se oculta al terminar el video. Parte de la simulación asumida en D-33 (riesgo SIC informado). | Andrés | 2026-10-11 |
| D-48 | Paquetes y upsell aplican también en la tienda web (no solo en el live). Los pedidos hoy se confirman en la tienda; objetivo: confirmarlos desde **Pancake** (POS + Botcake/WhatsApp) y despachar a Dropi desde Pancake. Pancake se conecta **desde la tienda** (fuente de verdad del pedido), no desde Live; Live solo habla con la tienda. | Andrés | 2026-10-11 |
| D-49 | Flujo de despacho: Live → Tienda → **Pancake POS (automático por API) → Dropi** (integración nativa ya usada por Andrés). Estados y **guía** vuelven de Pancake/Dropi a la tienda en tiempo real y Live los lee de la tienda. Prohibido cargar pedidos a mano en Dropi: se pierde el seguimiento. | Andrés | 2026-10-11 |
| D-50 | Integración Live → tienda implementada (P-36): migración 9 (cola `store_outbox` con trigger en la misma transacción, `brands.store_key`, campos de estado/guía/transportadora/rastreo, firmas de un solo uso, supresión), cliente de la tienda, sincronización cada 30 s (envío) y 10 min (estado/guía), política de la tienda en la casilla, SKU por talla/color y del upsell en el editor (no publica si faltan), panel con estado en la tienda, guía, «Reintentar» y «Avisar al cliente», endpoint de supresión firmado y simulador de la tienda. Ajuste a B1: no se reenvía un pedido con una versión de política que el comprador no aceptó. | Arkitecto | 2026-10-11 |
