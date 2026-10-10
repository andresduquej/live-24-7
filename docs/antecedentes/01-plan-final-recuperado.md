> Recuperado el 3 de octubre de 2026 del chat «Analiza plataformas simuladoras de l», del 28 de septiembre de 2026. Documento histórico: conserva afirmaciones y precios de esa conversación; no equivale a una verificación actual ni a una arquitectura aprobada.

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

