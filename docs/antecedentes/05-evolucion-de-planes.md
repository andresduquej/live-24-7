# Evolución de los planes

> Recuperado el 3 de octubre de 2026 del chat «Analiza plataformas simuladoras de l», del 28 de septiembre de 2026. Documento histórico: conserva afirmaciones y precios de esa conversación; no equivale a una verificación actual ni a una arquitectura aprobada.

## 01a0e973-94e5-74e3-8b03-37c3f2bcf316

# Análisis de plataforma para lives en bucle y venta por video

## Resumen

Evaluar la idea como un **SaaS para marcas**: cada marca sube la grabación de su propio live de TikTok y obtiene una URL donde el video empieza en bucle, con oferta, formulario y salida a WhatsApp. Mi valoración preliminar es favorable: el diferencial estaría en la experiencia de venta y la marca propia, más que en el bucle por sí solo.

## Investigación y documento

Crear [Analisis_plataforma_simulive.md](/Users/andres/Documents/Analisis_plataforma_simulive.md) con:

- Una matriz de plataformas de pago para **alojar y reproducir video** y otra para **simulive y video commerce**. Comparar capacidades verificadas, límites, precios y adecuación al caso; partir de Cloudflare Stream, Mux, Bunny Stream y los competidores del PDF, sin asumir que todas las afirmaciones del PDF siguen vigentes. [Cloudflare](https://developers.cloudflare.com/stream/pricing/) · [Mux](https://www.mux.com/pricing) · [Bunny](https://bunny.net/pricing/stream/)
- Una selección amplia y reproducible de repositorios gratuitos de GitHub, separando reproductores, servidores de video y herramientas de emisión en bucle. Registrar licencia, mantenimiento, funciones disponibles y costo de operarlos; no presentar el código gratuito como alojamiento gratuito.
- Un inventario de las mejores funciones observadas en el PDF, las imágenes y Loom: página vertical, reproducción inmediata, subtítulos, CTA, oferta, captura de datos, WhatsApp, upsell, comentarios, inserción y métricas. Priorizar cada función para primera versión o etapa posterior.
- Costos comparables para tres volúmenes de visualización, con fecha, moneda, supuestos de minutos vistos y enlaces directos a las tarifas. Cerrar con una recomendación de proveedor y una alternativa de menor costo.

## Criterios de decisión

- Medir “mejor que YouTube” según tu prioridad: página con marca propia, arranque rápido, video vertical, subtítulos y compra visible. Documentar que el inicio automático con sonido depende del navegador; la experiencia deberá contemplar inicio silenciado y activación del audio por el visitante. [MDN](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay)
- Distinguir el **bucle personal** que elegiste de un evento sincronizado: cada visitante comenzará desde el inicio. Esto evita recomendar una solución de emisión continua cuando basta con video bajo demanda y una página propia.
- Evaluar por separado la simulación completa que solicitaste —contador, comentarios y reacciones generados, sin etiqueta—. El informe explicará su viabilidad técnica y el riesgo de presentar actividad inventada como real, y dará una recomendación explícita antes de incluirla en una propuesta de lanzamiento. [SIC](https://sedeelectronica.sic.gov.co/sites/default/files/normatividad/082017/17108854Competencia.PDF) · [FTC](https://www.ftc.gov/news-events/news/press-releases/2024/08/federal-trade-commission-announces-final-rule-banning-fake-reviews-testimonials)

## Verificación y supuestos

Contrastar cada capacidad y precio decisivo con documentación oficial, comprobar enlaces y cálculos, y señalar lo que requiera demostración comercial. La primera versión asumida usa **subida manual de replays propios**, varias marcas, URL individual por video y cierre por WhatsApp; la captura automática de TikTok queda para una evaluación posterior. [TikTok](https://support.tiktok.com/en/live-gifts-wallet/tiktok-live/tiktok-live-replay?lang=vi)


## 01a0e979-d5b2-7283-bf48-a55eae64c572

# Estudio de viabilidad para la plataforma de lives grabados

## Resumen

Analizar un SaaS donde cada marca publica un live grabado como página de venta, crea una landing del producto y mide los pedidos de ambos recorridos. El piloto será con 3–5 marcas en Colombia. La decisión principal del estudio será **dónde alojar los videos para lograr reproducción rápida y sin anuncios a un costo sostenible**.

## Investigación de video

- Comparar **YouTube, Vimeo, Cloudflare Stream, Bunny Stream y Mux** con el mismo criterio: costo de almacenamiento y reproducción, arranque en móvil, calidad vertical, subtítulos, control visual, anuncios, analítica y facilidad para integrar la página de venta.
- Evaluar dos modos para la marca: pegar una URL externa o subir el archivo a la plataforma. La [página de ejemplo](https://live.andresduquelabs.com/livestream) usa un reproductor de **Vimeo**; [Webcake admite videos de YouTube y Vimeo](https://docs.pancake.biz/landing/st-f3/st-p1/st-s2/st-ss12?lang=en).
- Documentar el límite decisivo de YouTube: se puede cargar el video por ID y controlar su reproducción, pero **no se puede garantizar una experiencia sin anuncios ni cubrir su reproductor con comentarios**. Por eso el informe lo evaluará como opción económica, sin equipararlo a una fuente sin anuncios. [API de YouTube](https://developers.google.com/youtube/iframe_api_reference) · [Reglas del reproductor](https://developers.google.com/youtube/terms/required-minimum-functionality) · [Anuncios](https://support.google.com/youtube/answer/2475463?hl=en)
- Calcular costos para tres escenarios de minutos vistos y cantidad de videos, comprobando si el piloto puede mantenerse bajo **USD 200 mensuales**. Separar precios publicados de rendimiento real: la rapidez en Colombia necesitará una prueba posterior con el mismo archivo en los proveedores finalistas.

## Documento de producto y competencia

Crear un documento Markdown separado con matriz de plataformas pagas y repositorios gratuitos, fuentes y fecha de cada precio, y una recomendación principal con alternativa económica. Incluir el flujo confirmado: video de hasta 60 minutos, recorte simple, avance recordado en el mismo navegador, formulario editable con upsells, pedidos y exportación, WhatsApp para contra entrega, landing propia, subtítulos automáticos editables y panel por marca.

El documento también distinguirá lo necesario para el piloto de las integraciones posteriores. Evaluará la viabilidad de PayPal, Stripe, Wompi y PayU para que **cada marca reciba sus pagos directamente**, y revisará por separado el riesgo de mostrar espectadores, comentarios y supuestas compras simuladas como si fueran reales.

## Criterios para cerrar la recomendación

La opción recomendada deberá permitir una página de venta sin anuncios, ofrecer costos explicables al crecer la audiencia y conservar los controles necesarios para el flujo confirmado. El informe no dará por probado que un proveedor reproduce “más rápido” hasta medirlo con un video comparable; identificará el proveedor más prometedor y la prueba concreta para validarlo.


## 01a0ea50-161d-7031-8393-344f9da461f6

# Plataforma de lives grabados para comercio móvil

## 1. Objetivo y decisiones tomadas

Construir una plataforma independiente de tu página actual “Live 24/7”. Tú operarás el primer piloto para marcas colombianas; la arquitectura permitirá que después cada marca administre su propia cuenta como SaaS. El piloto se evaluará con **tres marcas que publiquen y envíen tráfico, al menos una que pague una tarifa fija y margen positivo por marca**, contando video y soporte.

Antes del primer tráfico real estarán operativos los dos tipos de video —archivo subido y URL/ID de YouTube—, la experiencia móvil, interacciones programadas, productos y upsells, checkout contraentrega, WhatsApp, panel de pedidos, CSV, analítica, píxeles publicitarios y recomendaciones editoriales con IA. Los subtítulos serán **opcionales durante la repetición**, no durante la presentación inicial como live.

## 2. Stack y arquitectura

| Capa | Elección | Motivo |
|---|---|---|
| Aplicación | Next.js, TypeScript, React y Tailwind; despliegue en Vercel Pro | Un solo proyecto para panel, páginas públicas y API interna. Vercel Pro cuesta USD 20/mes antes de consumos adicionales. [Next.js](https://nextjs.org/docs/app/getting-started/route-handlers), [Vercel](https://vercel.com/docs/plans/pro-plan) |
| Datos y acceso | Supabase Postgres, Auth y políticas RLS por marca | Aislar videos, pedidos y métricas desde el inicio. Proyecto en São Paulo y funciones web en la misma región. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [regiones](https://supabase.com/docs/guides/platform/regions) |
| Video propio | Cloudflare Stream, carga directa reanudable, reproducción HLS con reproductor propio | Permite interfaz móvil controlada, recorte inicial y cobro por minutos almacenados y entregados. [Carga](https://developers.cloudflare.com/stream/uploading-videos/direct-creator-uploads/), [reproductor](https://developers.cloudflare.com/stream/viewing-videos/using-own-player/web/), [precios](https://developers.cloudflare.com/stream/pricing/) |
| YouTube | YouTube IFrame Player API | Acepta ID o URL. Comentarios, corazones y CTA se ubican **fuera del reproductor**, respetando sus controles y reglas de incrustación. [API](https://developers.google.com/youtube/iframe_api_reference), [políticas](https://developers.google.com/youtube/terms/developer-policies-guide) |
| Procesos | Webhooks firmados de Cloudflare, Supabase Queues y tareas programadas de Vercel | Procesar video, generar análisis, reintentar integraciones y conciliar consumo sin bloquear el checkout. [Webhooks](https://developers.cloudflare.com/stream/manage-video-library/using-webhooks/), [Queues](https://supabase.com/docs/guides/queues), [Cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) |
| IA | Transcripción del video propio y modelo de texto con salida estructurada | Entrega recomendaciones con minuto exacto sobre gancho, ritmo, objeciones y CTA; nunca edita o publica el video automáticamente. Tu guía definirá la rúbrica final. [Subtítulos y transcripción de Stream](https://developers.cloudflare.com/stream/edit-videos/adding-captions/), [salidas estructuradas](https://platform.openai.com/docs/api-reference/responses) |

El repositorio será nuevo, con Git, migraciones de base de datos, entornos de desarrollo y producción, CI y secretos fuera del código. La página comercial existente seguirá aparte.

## 3. Funcionamiento que se implementará

- **Panel:** marcas aisladas; videos con nombre interno editable; carga de archivo de hasta 60 minutos o enlace de YouTube; punto de inicio; producto principal, variantes, precio, peso, stock y upsells; mensajes de cuenta oficial y comentarios programados con nombres genéricos, personalizados o mixtos. Tu cuenta operará todas las marcas en el piloto.
- **Página pública `/live/{slug}`:** diseño vertical para móviles, inicio silenciado con botón para activar audio y alternativa de tocar para reproducir. Cada visitante comienza en el gancho configurado y conserva su progreso en el mismo navegador. Al terminar aparece el estado de repetición y se habilitan subtítulos opcionales. Habrá una vista básica usable en computador y tableta.
- **Interacción:** comentarios y corazones programados según el segundo del video; el visitante puede dar corazones repetidos. Sus comentarios se guardan para el operador y se muestran solo a ese visitante. El panel distinguirá eventos programados de acciones reales, aunque la presentación pública seguirá el concepto que definiste.
- **Compra:** CTA y ficha de producto abren un formulario móvil de nombre, WhatsApp y dirección. El comprador ve producto, upsells, flete y total **antes de confirmar**. El pedido queda en el panel con código y estados; puede exportarse a CSV. Después de guardarlo se abre, por acción del comprador, un enlace de WhatsApp con el resumen concatenado. Se medirán por separado formulario enviado y WhatsApp abierto.
- **Flete y despacho:** primero se intentará obtener de Dropi acceso para cotizar y elegir transportadora desde el panel. Si su API no habilita la cotización, usarás una **tabla de tarifas Dropi actualizable** por municipio y peso. No se aceptará un pedido sin tarifa aplicable; si la tarifa cargada difiere después de confirmar, la marca respetará el total mostrado al comprador. Tras validar el pedido, el operador lo enviará a Dropi y elegirá la transportadora disponible. La operación manual permitirá el piloto si el acceso API tarda.
- **Medición:** retención por segundo, clics CTA, pedidos, upsells, corazones reales y programados, fuente de tráfico y costo de minutos de video. Cada marca podrá añadir sus IDs de Meta, Google, TikTok y Clarity; los datos personales del formulario no se enviarán como texto a esos sistemas. Clarity tendrá enlace a su panel y la retención de video se calculará en nuestra aplicación. [Clarity](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-setup)

Las entidades centrales serán marca, usuario, video, campaña, evento programado, producto, oferta, sesión, evento de reproducción, pedido, cotización, integración, consumo y análisis de IA. La API del piloto será interna: publicación de campaña, recepción de eventos, cotización, creación y confirmación de pedidos, exportación y webhooks. Una API pública para marcas queda para la etapa SaaS.

## 4. Orden de construcción y control económico

1. **Base:** repositorio, autenticación, separación de marcas, modelos de datos y panel de configuración.
2. **Experiencia completa de video:** ambas fuentes, página móvil, recorte o punto de inicio, interacciones y repetición con subtítulos opcionales.
3. **Venta:** producto y upsells, tabla de fletes, formulario, pedido, WhatsApp, estados y CSV.
4. **Medición e IA:** retención, píxeles, Clarity, transcripción y reporte editorial. Para analizar un video reproducido desde YouTube se adjuntará el archivo original o su transcripción.
5. **Logística y piloto:** comprobar funciones reales de la cuenta Dropi, conectar las disponibles, probar el flujo manual restante y publicar las primeras campañas. El cobro a las marcas será una tarifa fija acordada y facturada fuera de la plataforma.

Presupuesto inicial de referencia: Vercel Pro USD 20 + Supabase Pro desde USD 25 + Stream desde USD 5 por 1.000 minutos almacenados y USD 1 por 1.000 minutos entregados. Con 80.000 minutos entregados serían **USD 130** para esas tres partidas; IA, dominio, impuestos y excedentes ocuparían el margen restante hasta tu objetivo de USD 200. Se configurarán cupos por marca, avisos y pausa de nuevas reproducciones al alcanzar el límite. La medición propia se conciliará con los minutos facturables de Cloudflare, que también pueden incluir segmentos precargados. [Vercel](https://vercel.com/docs/plans/pro-plan), [Supabase](https://supabase.com/pricing), [Stream](https://developers.cloudflare.com/stream/pricing/)

## 5. Verificación, dependencias y expansión

**Pruebas de aceptación:** iPhone y Android a 320, 375 y 430 px; reproducción silenciada, desbloqueo de audio y fallo de autoplay; ambos orígenes de video; final y repetición; comentarios por tiempo; pedido con upsell y flete visible; WhatsApp y CSV correctos; pedido duplicado; aislamiento entre marcas; límite de minutos; fallo de Dropi y operación manual. Antes de publicar, se probarán los eventos de Meta, Google y TikTok sin incluir nombre, teléfono ni dirección.

**Insumos para construir:** archivo de video de prueba, cuenta Cloudflare, proyecto Supabase, acceso Vercel, número de WhatsApp comercial, cuenta Dropi y solicitud de credenciales de integración, IDs publicitarios y tu guía de análisis con IA. La disponibilidad de cotización y selección de transportadora por API de Dropi **aún no está verificada**; será la primera comprobación técnica del módulo logístico.

**Investigación regional posterior al piloto:** Efi Commerce se evaluará como alternativa; su sitio confirma operación logística e integración con transportadoras, pero no encontré documentación pública suficiente para prometer un conector. Para Ecuador, Sendifico publica una API multitransportadora; para Perú, Chazki publica una API de creación y seguimiento de entregas. Dropi declara cobertura en ambos países. Ninguno se activará en el piloto colombiano. [Efi](https://effi.com.co/), [Sendifico](https://sendifico.com/api/), [Chazki](https://docs.chazki.com/peru), [Dropi](https://www.dropi.co/ec/servicio-logistico)

Tomaré tu revisión de la legislación colombiana como antecedente aportado por ti, sin presentarla como una validación jurídica hecha en esta conversación. Antes de publicar cada campaña quedarán revisables sus textos, cifras y mensajes programados concretos; la SIC exige que la publicidad digital sea veraz, clara y verificable. [SIC](https://sedeelectronica.sic.gov.co/publicaciones/boletin-juridico/boletin/superindustria-declara-publicidad-enganosa-en-materia-digital-ofrecida-por-youtube-y-ordena-devolver-el-dinero)


## 01a0ea6d-de3f-7303-8119-f97abd8195a7

# Plan actualizado: plataforma de lives grabados con Dropi

## 1. Objetivo

Construir una plataforma independiente de tu web actual. Tú operarás el piloto para marcas en Colombia; el sistema tendrá separación de datos por marca para convertirse después en un SaaS autoservicio.

El primer piloto incluirá videos subidos y videos por ID de YouTube, experiencia móvil, interacciones programadas, producto y upsells, checkout contraentrega, WhatsApp, pedidos, CSV, analítica, píxeles, recomendaciones con IA y cotización de flete. Su éxito se medirá con tres marcas que publiquen y envíen tráfico, una que pague una tarifa fija y margen positivo por marca.

## 2. Stack

| Componente | Elección |
|---|---|
| Web, panel y API interna | Next.js con TypeScript y Tailwind, alojado en Vercel Pro. [Documentación](https://nextjs.org/docs/app/getting-started/route-handlers) |
| Datos y acceso | Supabase Postgres y Auth, con políticas de aislamiento por marca. Base de datos y funciones en São Paulo. [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) |
| Videos subidos | Cloudflare Stream con carga reanudable, recorte y reproductor HLS propio. [Stream](https://developers.cloudflare.com/stream/) |
| Videos por ID | YouTube IFrame Player API; comentarios, corazones y CTA fuera del reproductor de YouTube. [API y reglas](https://developers.google.com/youtube/terms/developer-policies-guide) |
| Trabajos de fondo | Webhooks de Stream, Supabase Queues y tareas programadas para procesar videos, IA, integración y consumo. [Queues](https://supabase.com/docs/guides/queues) |
| IA | Transcripción y recomendaciones con marcas de tiempo; el análisis seguirá la guía que compartirás antes de implementar ese módulo. La IA no editará el video automáticamente. |

Habrá un repositorio nuevo y aislado, migraciones, CI, entornos de prueba y producción, y secretos almacenados solo en el servidor.

## 3. Integración Dropi: lo que ahora sabemos

El [esquema OpenAPI oficial que compartiste](https://api.dropi.co/docs/integrations?integrations-api-docs.json) documenta estas operaciones útiles para el producto:

- **Acceso:** `/integrations/login` y `/integrations/shops/store` crean una tienda de integración y su token. Las demás llamadas usan `dropi-integration-key`. El token permanecerá cifrado del lado del servidor; el navegador nunca lo recibirá.
- **Preparación:** listado de productos, bodegas, departamentos y ciudades; comprobación de cobertura y listado de transportadoras.
- **Checkout:** `POST /integrations/orders/cotizaEnvioTransportadoraV2` devuelve cotizaciones de las transportadoras habilitadas, con identificador, servicio y `precioEnvio`. Requiere ciudad, dirección, nombre, teléfono y productos con **ID de Dropi, cantidad, precio y peso**. Por eso el comprador introducirá sus datos antes de ver el total, pero **no confirmará el pedido hasta ver el flete**.
- **Pedidos:** `POST /integrations/orders/myorders` crea la orden; hay consultas para listar órdenes, leer detalle y buscar por número de guía.

**Límite detectado:** el cuerpo documentado para *crear una orden* no incluye un campo para elegir transportadora. Tu decisión es hacer esa elección manualmente en Dropi. Por tanto, el panel propio permitirá fijar para cada campaña una transportadora preferida o «la cotización más barata». Mostrará al comprador el precio de esa opción y guardará la elección; al confirmar el pedido, tú seleccionarás la misma transportadora en Dropi antes del despacho.

La primera prueba de integración verificará con tu cuenta que se puede crear la tienda, obtener el token, cotizar un producto real y seleccionar manualmente la transportadora. Si crear por API asigna una transportadora de inmediato, **no se usará ese endpoint para despachar**: el pedido quedará pendiente en nuestro panel, se creará manualmente en Dropi y se registrará su ID o guía para seguimiento. El esquema confirma rutas disponibles, pero todavía no confirma permisos ni comportamiento real de tu cuenta.

La cotización por API pasa a ser la opción principal. La **tabla de tarifas Dropi actualizable** que elegiste queda como contingencia cuando no haya acceso a cotización; solo permitirá confirmar pedidos para rutas con tarifa vigente cargada. La marca respetará el total mostrado al comprador.

## 4. Producto y flujo de datos

1. En el panel configuras la marca, su WhatsApp, video de hasta 60 minutos o ID de YouTube, nombre interno, punto de inicio, producto principal, variantes, peso, upsells, CTA, comentarios con nombres configurables y mensajes de cuenta oficial.
2. El visitante abre `/live/{slug}` en móvil. El video intenta iniciar silenciado y ofrece un toque para reproducir si el navegador lo exige. Cada visitante empieza en el gancho configurado y conserva su avance en ese navegador. Al terminar aparece la repetición, con subtítulos opcionales; durante la primera presentación como live no se muestran.
3. El sistema ejecuta comentarios y corazones según el tiempo del video. Los corazones y comentarios reales se registran aparte de los programados. Los comentarios enviados por un visitante se muestran solo a él y al operador en el panel.
4. El CTA abre producto y formulario. Con los datos de destino, el servidor consulta Dropi, calcula producto + upsells + envío y presenta el total. Al confirmar se crea un pedido interno con código. El comprador puede abrir WhatsApp con el resumen precargado; el mensaje lo envía él.
5. Tú validas el pedido, eliges la transportadora en Dropi y registras o sincronizas la orden y guía. El panel ofrece estados, exportación CSV, retención por segundo, CTA, pedidos, consumo de video y margen. Cada marca tendrá sus propios IDs de Meta, Google, TikTok y Clarity; los datos del formulario no se enviarán como texto a los píxeles.

La API pública para clientes y la suscripción automática quedan para la fase SaaS. En el piloto tú administras las marcas y cobras una tarifa fija por fuera de la plataforma.

## 5. Construcción, costos y aceptación

**Orden de trabajo:** base y separación de marcas → ambos reproductores → interacciones y productos → checkout y cotización Dropi → pedidos y despacho → analítica y píxeles → IA → piloto. Todo el concepto debe pasar las pruebas antes de recibir tráfico de compradores.

**Presupuesto:** Vercel Pro USD 20/mes, Supabase Pro desde USD 25/mes y Cloudflare Stream desde USD 5 por 1.000 minutos almacenados más USD 1 por 1.000 minutos entregados. Con 80.000 minutos entregados, esas tres partidas suman aproximadamente **USD 130**, dejando margen del objetivo de USD 200 para IA y otros consumos. Se configurarán avisos, cupos por marca y pausa de nuevas reproducciones al agotarlos; los minutos estimados se conciliarán con la medición facturable de Stream. [Vercel](https://vercel.com/docs/plans/pro-plan), [Supabase](https://supabase.com/pricing), [Cloudflare](https://developers.cloudflare.com/stream/pricing/)

**Pruebas de aceptación:** iPhone y Android a 320, 375 y 430 px; reproducción de ambas fuentes; bloqueo de autoplay; secuencia de comentarios; final y repetición; cotización de distintas ciudades y transportadoras; ruta sin cobertura; total con upsell; pedido duplicado; WhatsApp y CSV; fallo de Dropi; selección manual y guía; aislamiento de datos entre marcas; y pausa por consumo.

**Dependencias para ejecutar:** video original de prueba, guía de análisis para IA, número de WhatsApp comercial y acceso de integración de Dropi. Tu cuenta Dropi existe; falta comprobar el `white_brand_id`, el tipo de tienda permitido y el token para esta integración. Efi Commerce seguirá como alternativa de investigación. Ecuador y Perú quedan fuera del piloto colombiano; las opciones identificadas para estudiar después son la [API multitransportadora de Sendifico](https://sendifico.com/api/) en Ecuador y la [API de Chazki](https://docs.chazki.com/peru) en Perú.

Tu revisión legal colombiana se registra como antecedente aportado por ti. Los textos, contadores y mensajes concretos de cada campaña quedarán visibles para revisión antes de publicarlos; la [SIC exige publicidad digital veraz y verificable](https://sedeelectronica.sic.gov.co/publicaciones/boletin-juridico/boletin/superindustria-declara-publicidad-enganosa-en-materia-digital-ofrecida-por-youtube-y-ordena-devolver-el-dinero).


## 01a0ea70-56bc-7fe1-b3dc-1605ad521ccb

# Plan de construcción de Live 24-7

## 1. Producto y criterio de éxito

Construir un piloto para **tres marcas**, independiente de la página actual. Cada marca tendrá sus videos, campañas, productos, pedidos y métricas aislados. La experiencia de compra estará diseñada para teléfonos; computador y tableta tendrán una vista funcional básica.

El piloto se considerará validado cuando tres marcas aporten video y tráfico, al menos una pague una tarifa fija y el margen por marca sea positivo después de contar video, infraestructura, análisis con IA y soporte. La facturación a marcas será manual en esta etapa.

La [guía de Live Selling aportada por el usuario](/Users/andres/Downloads/HAM_Live247_GuiaCompleta%20(2).pdf) será la base del módulo **Guía** y del análisis editorial. Se adaptará al producto sin la marca HAM. Sus recomendaciones y cifras de conversión se presentarán como consejos, no como resultados garantizados. La evaluación exigirá sus siete fases: gancho, demostración, oferta, objeciones, cierre con urgencia, reentrada y cierre natural.

## 2. Experiencia de la marca y del comprador

- **Campañas:** la marca carga un video propio de hasta 60 minutos o vincula una URL/ID de YouTube. Para analizar automáticamente un video de YouTube también deberá cargar una copia privada del archivo original. Podrá asignar nombre interno, producto principal, ofertas adicionales, CTA, comentarios programados, mensajes de marca y nombres visibles configurables.
- **Reproducción:** los archivos propios usarán un reproductor vertical con Cloudflare Stream; YouTube usará su reproductor oficial, sin elementos superpuestos dentro de este. Ambos comenzarán silenciados cuando el navegador permita reproducción automática y ofrecerán un toque para iniciar cuando no la permita.
- **Dos modos por campaña:** el predeterminado empieza en el gancho, llega al cierre, muestra que terminó y permite repetirlo manualmente; los subtítulos estarán disponibles en esa repetición. El modo opcional repite el video de forma continua, con un cierre breve y transición al gancho. Cada visitante empieza su propia sesión desde el inicio: **no habrá una transmisión sincronizada para todos**. Al volver al mismo navegador se conserva el avance de la sesión; otro navegador o dispositivo inicia una nueva.
- **Interacción:** corazones y comentarios programados seguirán marcas de tiempo y se reiniciarán en cada vuelta del bucle. Los comentarios reales de visitantes y las interacciones programadas se almacenarán y medirán por separado. La marca podrá responder desde su panel. La presentación pública y los mensajes comerciales deberán usar textos verificables; pedidos, testimonios, stock y escasez no se afirmarán como reales sin respaldo de la marca.
- **Compra:** el CTA abrirá un formulario móvil de nombre, WhatsApp y dirección. Antes de confirmar mostrará producto, ofertas adicionales, envío y total. Habrá confirmación del pedido, estados en el panel, exportación CSV y un enlace de WhatsApp iniciado por el comprador con mensaje preparado. El piloto será de contraentrega, sin pasarela de cobro al comprador.

## 3. Arquitectura e integraciones

- **Aplicación:** Next.js, TypeScript y Tailwind en Vercel Pro; Supabase en São Paulo para PostgreSQL, autenticación, almacenamiento de datos y políticas de aislamiento por marca. Los procesos diferidos usarán Supabase Queues y Vercel Cron.
- **Video:** Cloudflare Stream para carga, almacenamiento, HLS y subtítulos de archivos propios; YouTube IFrame API para videos enlazados. Las campañas guardarán origen, ID del recurso, duración, modo de reproducción y estado de publicación. Las sesiones guardarán avance y número de vueltas; los eventos distinguirán reproducciones, retención, CTA, comentarios, corazones y pedidos.
- **Análisis audiovisual automático:** un trabajo de Google Cloud Run con FFmpeg y OpenCV procesará el archivo privado. Muestreará el principio, el final y puntos distribuidos por todo el video para detectar iluminación, desenfoque, encuadre vertical, volumen, silencios, saturación y continuidad del bucle. La transcripción y las imágenes muestreadas alimentarán un análisis estructurado con IA que ubicará las siete fases, CTA, precio, objeciones y referencias temporales. Si la marca aporta un clip o guion de anuncio, el informe comparará su promesa con los primeros 30 segundos del live. El clip será opcional y su ausencia no reducirá la nota. Esta arquitectura se apoya en [Cloud Run Jobs](https://cloud.google.com/run/docs/create-jobs) y las funciones de [video y subtítulos de Cloudflare Stream](https://developers.cloudflare.com/stream/edit-videos/adding-captions/).
- **Informe previo a publicar:** nota de 0 a 100, notas por fase, hallazgos audiovisuales, evidencia con minuto y segundo, acciones ordenadas por prioridad y lista de publicación. El análisis no atribuirá aumentos de ventas a una técnica sin datos de la campaña. La nota baja por sí sola generará recomendaciones; bloquearán la publicación un video ilegible o sin audio utilizable, la falta de producto/CTA o de alguna de las siete fases, o un envío que no pueda cotizarse. Si la IA se equivoca, solo el fundador podrá levantar el bloqueo, dejando motivo y registro de auditoría. Una marca no podrá hacerlo.
- **Datos y medición:** IDs de Meta Pixel, Google, TikTok y Clarity propios de cada marca; métricas internas de retención y embudo sin mezclar actividad real con programada. Consentimiento y textos de tratamiento de datos para nombre, WhatsApp y dirección; la definición contractual de responsabilidades entre plataforma y marca formará parte de la preparación del piloto.

## 4. Pedidos y logística del piloto

La primera integración será **Dropi más una transportadora disponible en su cotización**. El servidor custodiará las credenciales y llamará a los endpoints de productos, ciudades, cobertura y cotización; el comprador verá el envío antes de confirmar. Si una ruta no se puede cotizar, no se aceptará el pedido hasta resolverla.

Tras confirmar, el sistema guardará el pedido y lo enviará a Dropi con control de duplicados y registro de errores. La [documentación de Dropi](https://api.dropi.co/integrations/documentation#/) permite cotizar por transportadora, pero el esquema público de creación de pedidos no confirma un campo para escogerla. Por ello, **la selección y validación final de transportadora se hará manualmente en Dropi durante el piloto**. Las credenciales y el comportamiento de una cuenta real se comprobarán antes de activarlo. EFI Commerce quedará documentado como alternativa; Ecuador y Perú, incluidas sus transportadoras, serán una etapa posterior.

## 5. Entrega, pruebas y límites

1. **Base:** cuentas aisladas, campañas, carga de video, ambos reproductores y las dos modalidades de sesión.
2. **Conversión:** productos, interacción, formulario, cotización Dropi, pedidos, WhatsApp y panel.
3. **Calidad:** análisis audiovisual y editorial automático, informe, bloqueo de publicación y excepción auditada.
4. **Piloto:** instrumentación, píxeles, métricas, alertas, tres marcas y revisión de costos e ingresos antes de ampliar el servicio.

Se probarán pantallas móviles de 320, 375 y 430 px; autoplay permitido y bloqueado; video propio y YouTube; dos visitantes con tiempos de inicio distintos; fin y repetición frente a bucle continuo; eventos reiniciados por vuelta; subtítulos en repetición; rutas logísticas válidas e inválidas; duplicados de pedidos; aislamiento entre marcas; y videos de referencia con fallos conocidos de audio, imagen y estructura para comprobar el informe de IA.

El presupuesto objetivo será **menos de USD 200 mensuales**. La estimación inicial de Vercel, Supabase y Cloudflare ronda USD 130 para el escenario de consumo definido previamente, dejando margen para IA y procesamiento, pero no constituye un precio garantizado. Se medirán minutos entregados, almacenamiento, descargas para análisis y uso de IA; habrá alertas y se pausará la apertura de nuevas reproducciones al acercarse al límite operativo. Se registrará el costo y el tiempo de soporte por marca para decidir si convertir el piloto en un SaaS de autoservicio.

