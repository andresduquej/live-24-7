> Recuperado el 3 de octubre de 2026 del chat «Analiza plataformas simuladoras de l», del 28 de septiembre de 2026. Documento histórico: conserva afirmaciones y precios de esa conversación; no equivale a una verificación actual ni a una arquitectura aprobada.

# Documento de concepto e investigación: plataforma de video commerce «simulive»

**Versión para revisión — 28 de septiembre de 2026**

## 1. Concepto

Crear una plataforma SaaS para que marcas conviertan grabaciones de sus lives de TikTok en páginas de venta móviles. Cada visitante entra mediante una URL propia, ve el video desde un inicio configurado y puede interactuar, consultar el producto y hacer un pedido sin salir de la experiencia.

El piloto será con **3 a 5 marcas en Colombia**. Después se evaluará la expansión a otros países de habla hispana en Latinoamérica. La primera versión utiliza videos pregrabados; transmitir en directo queda fuera de esta fase.

El objetivo de producto es ofrecer una **experiencia de compra móvil mejor integrada que abrir un enlace de YouTube**. La calidad de carga y reproducción deberá comprobarse con pruebas reales; no se puede afirmar todavía que será superior a YouTube en todas las redes y dispositivos.

## 2. Decisiones de producto confirmadas

| Área | Requisito acordado |
|---|---|
| Dispositivos | Experiencia principal para teléfonos en formato vertical. Computador y tablet tendrán una versión básica para ver y comprar. |
| Origen del video | La marca podrá subir un archivo o pegar una URL/ID de YouTube. El ejemplo aportado es [este video](https://youtu.be/EHZFnid4wC4), cuyo ID es `EHZFnid4wC4`. |
| Inicio | Intentar reproducción automática **sin sonido**; mostrar un botón claro para activarlo. Si el navegador bloquea la reproducción, ofrecer un botón para comenzar. |
| Gancho inicial | Permitir recortar el comienzo de un archivo subido o configurar el segundo de inicio de un video de YouTube. Cada visitante empieza desde ese punto. |
| Nombre del video | Nombre interno editable para identificar interacciones, pedidos, métricas y exportaciones. No se muestra al comprador. |
| Duración inicial | Videos de hasta 60 minutos, sujetos a validación técnica y de costos. |
| Subtítulos | Generación automática y edición para archivos subidos. |
| Producto | Un producto principal por video, con ofertas adicionales durante la compra. Los productos se crean manualmente. |
| Comentarios | Mensajes programados en momentos del video. Sus autores pueden tener nombres genéricos, personalizados o una mezcla. Los mensajes de la marca tienen identidad propia. |
| Comentarios del visitante | Se registran para que la marca pueda responder; en esta fase se muestran únicamente a quien los escribió. |
| Corazones | Animaciones automáticas y toques reales del visitante. El contador visible combina ambos; las métricas internas los mantienen separados. |
| Final | Mostrar que el video terminó y ofrecer repetirlo, identificando esa nueva visualización como «repetición», o visitar la página del producto. |
| Compra | Botón durante el video que abre un formulario móvil configurable, inspirado en el flujo observado de [Releasit](https://apps.shopify.com/releasit-cod-order-form). |
| Pedidos | Guardar y exportar pedidos. Para contraentrega, generar un mensaje consolidado que el comprador inicia por WhatsApp. Para pago anticipado, redirigir a la pasarela y confirmar el resultado. El dinero llega directamente a la marca. |
| Integraciones de pago previstas | PayPal, Stripe, Wompi y PayU; habrá que comprobar disponibilidad, requisitos y alcance de cada API para las marcas del piloto. |
| Analítica | Curva de retención dentro del video, clics, formularios y pedidos capturados, separados por video y campaña. |
| Clarity | Cada marca conecta su propio proyecto de Microsoft Clarity y accede a él mediante un enlace desde el panel. |
| Análisis con IA | Al subir un archivo, la plataforma propone mejoras del gancho y el ritmo con marcas de tiempo. La marca decide qué editar. La guía de grabación que aportarás definirá los criterios. |

**Regla de datos:** cada video debe conservar un identificador estable aunque cambie su nombre. Así, renombrarlo no rompe la relación con pedidos e interacciones anteriores.

## 3. Experiencia del comprador

1. El visitante abre la URL de campaña en su teléfono. La página prioriza que aparezca el video y empiece a moverse cuanto antes.
2. El audio permanece apagado hasta que el visitante lo activa.
3. Aparecen mensajes programados y corazones automáticos. El visitante puede tocar el corazón repetidamente; sus toques quedan registrados como interacciones reales.
4. El producto principal y el botón de compra permanecen accesibles sin tapar información esencial.
5. Al pulsar «Comprar», se abre un formulario con producto, ofertas adicionales, datos de contacto, dirección y método de pago.
6. El pedido se guarda con referencia al video, campaña, momento de reproducción y origen de tráfico. Según el método elegido, continúa por WhatsApp o por pasarela.
7. Al terminar, el visitante puede repetir el video o ir a la página propia del producto.

La [demo móvil de Pancake](https://www.pancake.lat/lanzamiento_dropi) sirve como referencia de video vertical, comentarios, productos y compra en una misma página. En la revisión a **390 px** el recorrido principal era utilizable; a **320 px** observé textos y controles recortados en partes del formulario. Por eso, el piloto debe probar expresamente teléfonos estrechos y el formulario completo.

## 4. Dos modos de reproductor

### A. Video subido a la plataforma

Es el modo que permite mayor control visual: corazones y comentarios sobre la imagen, controles propios, subtítulos editables y análisis del archivo. Requiere pagar almacenamiento y minutos o tráfico de reproducción.

### B. Video mediante ID de YouTube

La marca pega una URL o un ID. La plataforma crea la página de venta y utiliza el reproductor insertado de YouTube, evitando almacenar otra copia. YouTube documenta la inserción mediante `https://www.youtube.com/embed/VIDEO_ID`, el inicio automático y el bucle. [Parámetros oficiales](https://developers.google.com/youtube/player_parameters).

Este modo tiene límites concretos:

- [YouTube prohíbe colocar elementos visuales sobre cualquier parte de su reproductor insertado](https://developers.google.com/youtube/terms/required-minimum-functionality). Los corazones, comentarios y controles comerciales propios deben ir **fuera** del área del reproductor.
- YouTube [puede mostrar anuncios aunque el canal no haya activado la monetización](https://support.google.com/youtube/answer/2475463?hl=es). El parámetro `rel=0` tampoco elimina completamente los videos relacionados. [Documentación del reproductor](https://developers.google.com/youtube/player_parameters).
- El reproductor debe cargarse dentro de una página que proporcione el encabezado `Referer`. Abrir la URL `/embed/` directamente en una pestaña puede dar el error 153; [YouTube explica expresamente ese caso](https://support.google.com/youtube/answer/171780?hl=en).

**Decisión:** mantener ambos modos. El video subido ofrece la experiencia visual completa; YouTube permite empezar con bajo costo y aprovechar videos ya publicados.

## 5. Alojamiento de video: opciones prioritarias

Precios públicos consultados el 28 de septiembre de 2026. Son referencias para modelar costos, no cotizaciones para el piloto.

| Opción | Lo que ofrece | Condición para este proyecto |
|---|---|---|
| [Mux](https://www.mux.com/pricing) | Reproductor, subtítulos, analítica y **100.000 minutos mensuales de entrega incluidos** según su página de precios. El plan gratuito limita el almacenamiento a 10 videos; el plan de pago elimina ese límite. | Candidato fuerte para prototipo y piloto. Hay que vigilar almacenamiento, procesamiento y límites del plan elegido. |
| [Cloudflare Stream](https://developers.cloudflare.com/stream/pricing/) | Precio fácil de proyectar: bloques de **USD 5 por 1.000 minutos almacenados al mes** y **USD 1 por 1.000 minutos entregados**. Codificación incluida. | Candidato fuerte para costos previsibles y API sencilla. |
| [Bunny Stream](https://bunny.net/pricing/stream/) | Almacenamiento desde **USD 0,01/GB**, distribución desde **USD 0,005/GB** y mínimo mensual de USD 1. | Podría resultar económico; el gasto depende del tamaño de los archivos, calidades y tráfico por región. Requiere prueba móvil desde Colombia. |
| [Vimeo](https://help.vimeo.com/hc/en-us/articles/12426275096337-Embedding-features-by-plan-type) | Inserción con personalización; los planes pagos permiten ocultar controles y usar un reproductor sin interfaz. | Referencia útil: las demos examinadas usaban Vimeo. Hay que revisar límites y contrato del plan antes de usarlo como infraestructura SaaS. |
| YouTube | Sin costo directo de alojamiento para la marca y entrada por ID. | Adecuado para el modo económico, con sus límites de anuncios, marca y elementos sobre el reproductor. |

**Recomendación de validación:** probar el mismo video vertical en Mux, Cloudflare Stream y Bunny Stream, en Android e iPhone, usando redes móviles colombianas. Medir tiempo hasta el primer fotograma, interrupciones, calidad percibida y costo por minutos efectivamente vistos. Elegir el proveedor principal con esos resultados. Mantener la arquitectura preparada para cambiar de proveedor sin rehacer las páginas.

El presupuesto objetivo mencionado para la infraestructura del piloto es **menos de USD 200 mensuales**. Debe comprobarse con una proyección de marcas, videos, visitantes y minutos promedio vistos; el número de videos por sí solo no determina el costo.

## 6. Analítica y Microsoft Clarity

Clarity aporta grabaciones de sesiones, mapas de calor e información sobre la interacción con la página. Cada marca debe crear su proyecto y proporcionar el ID para instalar su código de seguimiento en sus páginas. [Guía oficial de instalación](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-setup).

La **retención segundo a segundo del video** será una métrica propia. La [API de exportación de Clarity](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-data-export-api) ofrece métricas de la página, pero no esa curva de reproducción. También tiene límites de consulta; por eso la primera integración no depende de importar sus datos al panel.

Eventos mínimos de la plataforma:

- Inicio, pausa, reanudación, activación de sonido, progreso y finalización.
- Reacciones automáticas y toques reales por separado.
- Comentario enviado, clic en producto, apertura y abandono del formulario.
- Pedido creado, intento de pago y pago confirmado cuando aplique.
- Fuente de tráfico, campaña, video y segundo del video en que ocurrió cada acción.

La métrica comercial principal será **pedidos capturados**. Visualizaciones y corazones programados no se presentarán en el panel como interacción real.

## 7. Referentes comerciales y mejores características

| Plataforma | Característica útil para estudiar | Relación con nuestro producto |
|---|---|---|
| [YoloCast](https://www.yololiv.com/upload-and-stream) | Subir una grabación, programarla y emitirla hacia varios destinos. | Referencia de «simulive» programado; nuestro caso se centra en una página de venta individual por visitante. |
| [Upstream.so](https://upstream.so/) | Listas de videos pregrabados en reproducción continua 24/7 y emisión hacia otras plataformas. | Referencia para una fase futura de canal continuo, no requisito del primer piloto. |
| [SimuLive](https://simulive.us/) | Página de evento, chat programado y participantes virtuales. | Referencia directa para orquestar interacciones temporizadas. Sus afirmaciones comerciales requieren prueba independiente. |
| [EverWebinar](https://everwebinar.com/) | Chat, encuestas y ofertas que aparecen en momentos configurados de un video grabado. | Buena referencia para la línea de tiempo de mensajes y CTA. |
| [eWebinar](https://ewebinar.com/features/chat?hsLang=en) | Chat privado con aviso al equipo y respuesta posterior. | Inspiración para tratar las preguntas reales del visitante sin prometer atención en vivo. |
| [Demio](https://help.demio.com/en/articles/8769380-ai-moderator-for-on-demand-events) | Moderador de IA configurable para eventos grabados. | Referencia para una etapa posterior; la primera versión puede registrar preguntas y permitir seguimiento humano. |
| [Sprii](https://sprii.io/sprii-demo) | Live shopping en sitio propio y redes sociales. | Referencia para distribución y experiencia comercial. |
| [Videowise](https://videowise.com/product-tour/live-shopping) | Productos comprables dentro de la experiencia de video y reutilización de emisiones como replay. | Referencia para reducir pasos entre ver y comprar. |
| [LiveMeUp](https://www.livemeup.io/watch-live) | Cajón de productos, chat y compra asociados al video, con fuerte enfoque en Shopify. | Referencia para la presentación móvil de productos y repeticiones comprables. |
| [LiveStreamRecorder](https://www.livestreamrecorder.com/) | Grabar lives propios, buscar momentos y crear clips. | Referencia para adquisición y análisis de material, no para resolver el checkout. |

El [PDF adjunto de competencia](/Users/andres/Library/Containers/net.whatsapp.WhatsApp/Data/tmp/documents/2D32F8F8-D229-45CC-99D1-BF22C21CB366/Analisis_Competencia_Simulive.pdf) también menciona **Channelize.io, Mimo Live Sales, VTEX Live Shopping y 1Ecommerce/BeLive**. Quedan en el mapa de investigación, pero no tomaría todas las funciones atribuidas allí como verificadas sin revisar sus demos y documentación actual.

**Nota sobre las grabaciones de TikTok:** [TikTok indica que las repeticiones LIVE propias pueden verse y descargarse durante 30 días](https://support.tiktok.com/es/live-gifts-wallet/tiktok-live/tiktok-live-replay?invalid_lang=it). Esto corrige una afirmación de marketing encontrada en LiveStreamRecorder que sugiere que no existe una opción nativa para guardarlas.

## 8. Repositorios gratuitos de GitHub para evaluar

Son componentes o bases técnicas, **no una plataforma completa lista para operar este negocio**. El software puede ser gratuito y seguir generando costos de servidores, almacenamiento y distribución.

| Repositorio | Uso posible |
|---|---|
| [Video.js](https://github.com/videojs/video.js) | Reproductor web personalizable para videos alojados por la plataforma. |
| [hls.js](https://github.com/video-dev/hls.js) | Reproducción HLS en navegadores compatibles; puede servir bajo una interfaz propia. |
| [Shaka Player](https://github.com/shaka-project/shaka-player) | Reproductor adaptable para HLS/DASH. |
| [MediaCMS](https://github.com/mediacms-io/mediacms) | Referencia de gestión, carga, transcodificación y administración de medios. |
| [Owncast](https://github.com/owncast/owncast) | Referencia de infraestructura de emisión en directo para una fase futura. |
| [PeerTube](https://github.com/Chocobozzz/PeerTube) | Referencia de alojamiento y publicación de video autogestionados. |

La primera versión no necesita desplegar una infraestructura de live real para reproducir grabaciones de forma individual. Sí necesita un servicio de video fiable, un reproductor y la aplicación comercial alrededor.

## 9. Fases sugeridas

**Piloto comercial**

1. Cuentas de marca, videos por archivo o ID de YouTube y nombre interno.
2. Página móvil, inicio sin sonido, producto, comentarios programados y corazones.
3. Formulario, pedidos, WhatsApp para contraentrega y pagos anticipados.
4. Panel con retención propia, eventos, exportación y conexión por ID a Clarity.
5. Pruebas con 3 a 5 marcas y seguimiento del costo real por minuto visto.

**Siguiente fase**

- Análisis del video subido con recomendaciones de ganchos basadas en tu guía.
- Más plantillas de página y formulario, pruebas A/B y automatizaciones de seguimiento.
- Integraciones con CRM, hojas de cálculo y logística.
- Evaluación de captura autorizada de lives propios y, más adelante, emisión en directo.

## 10. Riesgos y puntos que la IA revisora debe cuestionar

1. **Transparencia comercial.** Se acordaron comentarios, corazones y un contador con actividad programada, además de una presentación de video grabado con apariencia de directo. En Colombia, la [SIC exige información comercial veraz y suficiente](https://sedeelectronica.sic.gov.co/temas/proteccion-al-consumidor/derechos-y-deberes/Informacion-enganosa). Antes de publicar, hace falta una revisión jurídica y de experiencia que defina cómo se identifica lo simulado, especialmente las supuestas compras o testimonios.
2. **Datos personales.** El formulario captura nombre, WhatsApp y dirección. Debe definirse la autorización y el tratamiento de esos datos conforme a la [Ley 1581 de 2012](https://sedeelectronica.sic.gov.co/sites/default/files/normatividad/Ley_1581_2012.pdf), además de protegerlos en el panel y en Clarity.
3. **Límites de YouTube.** El modo por ID debe respetar marca, anuncios, controles y prohibición de superposiciones del reproductor. No debe prometer la misma interfaz que el modo de archivo subido. [Requisitos oficiales](https://developers.google.com/youtube/terms/required-minimum-functionality).
4. **Costo y rendimiento.** El presupuesto inferior a USD 200 necesita un escenario medible de tráfico. La selección del proveedor debe basarse en pruebas móviles y factura estimada, no solo en el precio anunciado.
5. **Pagos.** Confirmar qué pasarelas puede contratar cada marca colombiana y cómo se verifican los pagos en el servidor antes de marcar un pedido como pagado.
6. **Alcance del análisis con IA.** La guía de grabación pendiente debe transformarse en criterios observables y recomendaciones útiles. Para un video introducido solo por ID de YouTube no se debe asumir acceso al archivo original ni a una transcripción utilizable.

**Resultado esperado del piloto:** una marca puede crear una página a partir de un video propio o de un ID de YouTube, dirigir tráfico móvil, recibir pedidos atribuibles al video y ver dónde abandonan los visitantes; la página carga y permite comprar correctamente en teléfonos pequeños.
