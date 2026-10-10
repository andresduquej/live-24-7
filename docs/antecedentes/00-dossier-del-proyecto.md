# Live 24-7 · Dossier recuperado y análisis de dimensiones

Preparado el 3 de octubre de 2026. Estado de El Arquitecto: profundización. Es una recopilación de antecedentes y una revisión crítica, pendiente de cerrar el diseño antes de producir el blueprint de implementación.

Actualización del 4 de octubre: se incorporó la [retroalimentación recibida](11-retroalimentacion-recibida.md) y se preparó un [brief revisado para una segunda opinión](10-brief-para-segunda-opinion.md). El recorte a video propio, operación manual de Dropi y revisión humana se presenta como propuesta para evaluar, no como arquitectura aprobada. El nuevo brief centra la validación en pedidos entregados por visitante, economía de contraentrega y horas de operación; incluye campos de negocio pendientes y un formato explícito de respuesta. Se corrigió una observación de capacidad de la revisión: tres videos de 60 minutos ocupan 180 minutos, por lo que caben en un bloque de 1.000 minutos. El dimensionamiento requiere número de videos y versiones. Los antecedentes que siguen se conservan como historia del proyecto.

## 1. Punto de partida confirmado hoy

Actualización confirmada por Andrés el 9 de octubre de 2026: **Hermes orquestará todo el trabajo del proyecto**, incluida la planificación, coordinación del desarrollo y seguimiento de la validación. Orca queda fuera del rol de orquestador. Esta decisión corresponde al proceso de desarrollo; no añade Hermes al runtime del producto. El entorno, los agentes ejecutores, los accesos y la configuración técnica siguen pendientes de especificar; esta actualización documental no acredita una migración ejecutada.

Andrés confirmó que el proyecto empieza desde cero y conserva el piloto para tres marcas. La forma propuesta es una aplicación web para múltiples marcas, operada inicialmente por el fundador, con una experiencia pública de compra desde teléfonos. La futura etapa SaaS incorpora autoservicio y cobro a marcas; el piloto no requiere construir ese negocio completo de una vez.

La necesidad es reutilizar grabaciones de lives para vender desde una URL propia, con video, productos, mensajes y pedido en el mismo recorrido. El diferencial por validar es la compra integrada y la operación para marcas, más que repetir un archivo.

## 2. Cómo leer la evidencia

| Etiqueta | Significado |
|---|---|
| Confirmado hoy | Respuesta explícita de Andrés en este chat. |
| Recuperado del chat | Requisito, decisión o análisis registrado el 28 de septiembre; cuando solo consta en un plan, no se presenta como una respuesta literal del usuario. |
| Documento aportado | Contenido de un archivo encontrado; su existencia no prueba que todas sus modificaciones hayan sido aprobadas. |
| Verificado hoy | Consulta actual de una fuente oficial, con el alcance indicado. |
| Propuesta actual | Recomendación de diseño para discutir; no sustituye silenciosamente una decisión anterior. |
| Pendiente | Información insuficiente o comportamiento que necesita prueba real. |

Se recuperaron los 15 turnos que devuelve la aplicación para el chat [Analiza plataformas simuladoras de l](codex://threads/01a0e973-928a-71c2-ae3d-ad36ee2609d2). Contienen cinco planes, la investigación, la evaluación de viabilidad y la revisión final. El historial conserva mensajes visibles; no contiene razonamientos internos ni todas las respuestas originales de los formularios de entrevista.

También se encontraron en Descargas la guía de Live Selling, el PDF de competencia y una versión corregida del plan. El Markdown de investigación que se proponía guardar en Documents no existe en la ruta citada: se recuperó su contenido desde la respuesta del chat.

## 3. Inventario del material recuperado

Los archivos de esta carpeta usan rutas relativas para que el paquete sea portable.

| Archivo | Uso |
|---|---|
| [01-plan-final-recuperado.md](01-plan-final-recuperado.md) | Último plan del chat; referencia histórica para comparar alcance. |
| [02-investigacion-recuperada.md](02-investigacion-recuperada.md) | Concepto, experiencia, proveedores, competencia y repositorios. |
| [03-viabilidad-recuperada.md](03-viabilidad-recuperada.md) | Viabilidad técnica, comercial y económica evaluada entonces. |
| [04-historial-recuperado.md](04-historial-recuperado.md) | Mensajes visibles y planes, ordenados cronológicamente. |
| [05-evolucion-de-planes.md](05-evolucion-de-planes.md) | Los cinco planes completos para rastrear cambios. |
| [06-revision-final-recuperada.md](06-revision-final-recuperada.md) | Cinco problemas detectados al revisar el plan del chat. |
| [07-guia-original.pdf](07-guia-original.pdf) | Copia íntegra del material editorial de Andrés, 21 páginas de PDF. |
| [08-competencia-original.pdf](08-competencia-original.pdf) | Copia íntegra del mapa de competidores, dos páginas. |
| [09-plan-corregido-aportado.md](09-plan-corregido-aportado.md) | Archivo localizado en Descargas; modificado el 28 de septiembre a las 20:52, hora de Colombia. |

La fecha de modificación del archivo corregido no permite deducir quién lo escribió ni su aprobación. Se preserva como fuente adicional, diferenciada del último plan guardado en el chat.

## 4. Dimensiones del proyecto

| Dimensión | Qué abarca | Qué necesita evidencia o cierre |
|---|---|---|
| Producto | Convertir un video en una página comercial móvil. | Beneficio medible frente al recorrido actual de cada marca. |
| Usuarios y operación | Fundador, marcas y compradores; la corrección propone colaboradores. | Permisos exactos y acceso de marcas desde la primera entrega. |
| Video | Archivo propio o ID de YouTube, inicio configurable, audio, repetición y bucle. | Tiempo de arranque real, continuidad, consumo y vigencia de sesiones. |
| Interacción | Comentarios programados, mensajes de marca y corazones; preguntas reales privadas. | Presentación pública, moderación y forma de responder. |
| Comercio | Producto, variantes, ofertas adicionales, formulario y confirmación. | Catálogo real, totales, reservas y vencimiento de cotizaciones. |
| Logística | Dropi, cotización por destino, transportadora, despacho y seguimiento. | Prueba con cuenta real y comportamiento ante respuestas ambiguas. |
| Calidad editorial | Guía, siete fases, análisis audiovisual e informe de IA. | Rúbrica calibrada y qué hallazgos requieren revisión humana. |
| Datos y seguridad | Separación por marca, credenciales, autorización, auditoría y respaldo. | Retención, permisos, restauración y responsabilidad operativa. |
| Medición | Retención, embudo, atribución, píxeles y Clarity. | Distinguir pedido capturado, pedido entregado y dinero recaudado. |
| Economía | Tarifa a marcas, costos por consumo y soporte. | Tráfico, minutos entregados, margen y precio mínimo. |
| Lanzamiento | Tres marcas, pruebas móviles, soporte y límites de uso. | Marcas comprometidas, material disponible y fecha de evaluación. |
| Expansión | Autoservicio, pagos, API pública, EFI, Ecuador y Perú. | Decisión posterior a la evidencia del piloto colombiano. |

## 5. Requisitos recuperados de la experiencia

### Para la marca

- Campañas con nombre interno editable; renombrar no cambia el identificador del video ni sus relaciones históricas.
- Archivo de hasta 60 minutos o enlace/ID de YouTube; punto de inicio configurable.
- Un producto principal, variantes y ofertas adicionales; precio, peso y datos para cotización.
- Comentarios programados por segundo, con nombres genéricos, personalizados o mezclados; cuenta oficial de marca diferenciada.
- Configuración de WhatsApp y de los IDs propios de Meta, Google, TikTok y Clarity.
- Panel con campañas, pedidos, estados, exportación CSV, consumo e informe editorial.
- Módulo educativo llamado Guía, adaptado sin la marca HAM.

### Para el comprador

1. Abre la URL del video desde su teléfono.
2. El video intenta reproducirse silenciado; hay controles para iniciar y activar el sonido.
3. Ve producto y CTA; mensajes y corazones siguen la reproducción.
4. Abre un formulario de nombre, WhatsApp y dirección, con ofertas adicionales si existen.
5. Ve el flete y el total antes de confirmar.
6. Recibe un código de pedido; puede iniciar WhatsApp con un resumen preparado.
7. Al finalizar, repite manualmente o continúa en bucle según la campaña.

El plan final limita la venta del piloto a contraentrega. Las pasarelas mencionadas en documentos anteriores dejaron de ser alcance inmediato. El comprador no necesita una cuenta en la plataforma.

### Reproducción e interacción

El concepto final usa una sesión por visitante; no es una transmisión en la que todos ven el mismo segundo. Cada nueva sesión empieza en el gancho. Hay dos modos: final con repetición manual y bucle automático. El chat también propuso recordar el avance al volver al mismo navegador, pero no definió cuánto dura ese recuerdo ni cómo se inicia una sesión nueva.

Los eventos programados deben seguir el reloj del reproductor, incluyendo pausas, saltos y reinicios; el tiempo de pared desde abrir la URL no basta. En las métricas se separan acciones reales y programadas. Los comentarios del visitante se muestran a ese visitante y al operador; no se acordó un chat público entre compradores.

YouTube exige que los elementos propios queden fuera del área de su reproductor y que se preserve la identificación por Referer. Son restricciones verificadas hoy en los [requisitos oficiales del reproductor](https://developers.google.com/youtube/terms/required-minimum-functionality). El modo de archivo propio permite la composición visual prevista; ambos modos deben tener diseños distintos.

## 6. Stack que constaba en el plan

Esta tabla recupera el diseño anterior; no fija versiones ni sustituye la futura confirmación de arquitectura.

| Pieza | Elección registrada | Responsabilidad |
|---|---|---|
| Aplicación | Next.js, TypeScript, Tailwind | Panel, página pública y API interna. |
| Hosting web | Vercel Pro | Servir la aplicación; no transportar archivos de video grandes por sus rutas. |
| Datos e identidad | Supabase PostgreSQL y Auth, región São Paulo | Datos, autenticación y separación por marca mediante políticas por fila. |
| Video propio | Cloudflare Stream | Carga reanudable, codificación y reproducción. |
| Video externo | YouTube IFrame API | Inserción y sincronización con el reproductor oficial. |
| Trabajo diferido | Supabase Queues y Vercel Cron | Integraciones, consumo y tareas breves pendientes. |
| Análisis audiovisual | Cloud Run Jobs, FFmpeg y OpenCV | Procesar archivos fuera de la petición web. |
| IA | Proveedor y modelo pendientes | Transcripción si hace falta e informe estructurado. |
| Original privado | R2 o Supabase Storage, en el plan corregido | Fuente del análisis, con acceso temporal y controlado. |
| Operación | Sentry, protección anti-bots y backups, en la corrección | Diagnóstico, protección del formulario y recuperación. |

No hay razón demostrada para introducir microservicios, una infraestructura de emisión en directo o chat multijugador en el piloto. La separación necesaria es entre la web y los trabajos de video de larga duración. El proveedor de almacenamiento original y el de IA siguen abiertos; no deben convertirse en dependencias duplicadas por inercia.

Las entidades mencionadas fueron marca, usuario, membresía/rol, video, campaña, producto, oferta, evento programado, sesión, evento de reproducción, comentario real, cotización, pedido, integración, consumo, análisis y auditoría. El siguiente diseño debe definir sus relaciones y estados; la lista histórica por sí sola no es un esquema implementable.

## 7. Dropi: evidencia actual y límite real

Se volvió a descargar hoy el [esquema público oficial de integración](https://api.dropi.co/docs/integrations?integrations-api-docs.json). Documenta cotización de envío y creación de órdenes. La cotización solicita datos de destino y productos identificados en Dropi, con cantidad, precio, peso y tipo. Su respuesta diferencia transportadora, servicio y precio. Esto implica un mapeo entre productos de la plataforma y productos de Dropi.

El cuerpo público de creación de orden no documenta un campo para seleccionar transportadora. Eso no prueba que el sistema lo prohíba; significa que no está confirmado por este contrato. Tampoco se probó el endpoint con una cuenta real ni se creó un pedido.

El piloto contemplaba elegir y validar la transportadora manualmente en Dropi. La corrección propone una cuenta de Dropi por comercio, credenciales cifradas y una bandeja de salida guardada con el pedido. Esa bandeja ayuda a no perder tareas, pero una clave única interna no garantiza ausencia de duplicados en Dropi si el proveedor acepta una orden y luego la conexión falla antes de devolver la respuesta. Hace falta reconciliación o un identificador externo verificable antes de reintentar una creación incierta.

También sigue pendiente comprobar si el valor cotizado incluye seguro, recargos y recaudo, cómo caduca la cotización y qué pasa si el costo cambia. Un pedido comercial no debería poder confirmar un total o una cobertura inválidos por ignorar una advertencia de IA.

## 8. Guía y análisis de IA

La guía original incluye preparación, grabación, guion, principios de venta, bucle, ecosistema digital, contenido, anuncio de invitación y checklist. Es material editorial del proyecto; sus afirmaciones sobre psicología y conversión no se toman como efectos demostrados de la plataforma.

Las fases desarrolladas son: gancho, demostración, oferta, objeciones/prueba social, cierre/urgencia, reenganche y cierre natural. Hay una inconsistencia que la rúbrica debe resolver: la tabla de distribución del tiempo enumera seis fases y suma el 100 %, mientras el desarrollo añade una séptima. No se puede exigir una distribución porcentual exacta de siete fases usando esa tabla sin ajustarla.

El análisis previsto combina transcripción, fotogramas y mediciones de audio/video. Entrega evidencia con tiempos, hallazgos por fase, recomendaciones y una puntuación. Puede comparar opcionalmente el anuncio con el comienzo del live. No edita ni publica automáticamente y no puede demostrar aumento de ventas solo a partir del contenido.

Propuestas de corrección técnica:

- Separar fallos medibles, valoración editorial y hallazgos inciertos; un muestreo de fotogramas no prueba la calidad de cada segundo.
- Registrar versión de rúbrica, modelo y entrada; temperatura baja no garantiza reproducibilidad ni elimina falsos negativos.
- Calibrar con videos de referencia anotados por una persona antes de usar la puntuación como condición de publicación.
- Diferenciar hallazgos editoriales que pueden aceptarse mediante revisión de invariantes comerciales que deben cumplirse: producto válido, precio calculable y ruta cotizable.
- No asumir que los subtítulos de Stream sustituyen siempre la transcripción necesaria del original, especialmente en campañas que solo reproducen desde YouTube.

## 9. Diferencias entre el plan del chat y el corregido

| Tema | Plan final del chat | Archivo corregido | Análisis actual |
|---|---|---|---|
| Excepción al bloqueo | Solo el fundador la autoriza. | La marca puede publicar tras reconocer hallazgos; fundador también. | Conflicto explícito; distinguir revisión editorial de integridad del pedido. |
| Roles | Aislamiento por marca, sin matriz completa. | Administrador, dueño y colaborador. | Mejora útil; permisos concretos pendientes. |
| Original de video | Archivo privado para análisis. | Original privado para ambas fuentes y carga directa reanudable a Stream. | Definir una sola entrada de archivo para evitar exigir doble carga. |
| Captura de pedido | Formulario y tratamiento de datos. | Autorización, anti-bots y límites de envío. | Incorporar al diseño con criterios observables; no garantiza ausencia de fraude. |
| Logística | Registro, control de duplicados y selección manual. | Cuenta por marca, cifrado, caché y bandeja de salida. | Propuesta sólida, pendiente reconciliación de órdenes inciertas. |
| Publicidad | Píxeles por marca. | Añade eventos desde servidor mediante Meta Conversions API. | No confundir pedido contraentrega con cobro efectivo; prever deduplicación. |
| Operación | Alertas de consumo y pausa. | Añade errores, restauración y avisos antes de pausar. | Definir responsable, canales, umbrales y margen frente al retraso de facturación. |
| Éxito comercial | Tres marcas, una paga y margen positivo. | Pide cifras y plazo concretos. | Sigue pendiente fijarlos; demanda no validada por la existencia del documento. |

## 10. Dimensionamiento económico

El objetivo histórico es menos de USD 200 al mes de infraestructura. No incluye automáticamente desarrollo, tráfico publicitario ni soporte. La revisión actual confirma una base de Vercel Pro de USD 20 con un asiento y Supabase Pro desde USD 25 con un proyecto; pueden existir consumos y proyectos adicionales. Fuentes: [Vercel Pro](https://vercel.com/docs/plans/pro-plan), [Supabase](https://supabase.com/pricing).

Para un bloque de video almacenado de hasta 1.000 minutos, el modelo ilustrativo es: USD 50 de base, más USD 0,001 por minuto de video entregado. IA, originales, procesos, dominios, impuestos y excedentes van aparte. Cloudflare incluye precarga y descargas; los segmentos reproducidos desde caché del navegador no se cobran de nuevo. Fuente y tarifa consultadas hoy: [Cloudflare Stream](https://developers.cloudflare.com/stream/pricing/).

| Supuesto de entrega nueva mensual | Video entregado | Base y entrega, aproximadas |
|---|---:|---:|
| 1.000 visitas, 10 minutos entregados por visita | 10.000 min | USD 60 |
| 1.000 visitas, 60 minutos entregados por visita | 60.000 min | USD 110 |
| 1.000 visitas, 180 minutos entregados por visita | 180.000 min | USD 230 |
| 10.000 visitas, 10 minutos entregados por visita | 100.000 min | USD 150 |

Estas cifras son cálculos, no una factura prevista. El escenario de 180 minutos supone que las vueltas vuelven a descargar segmentos; no equivale a afirmar que cada repetición genera entrega facturable. Si se usan más de 1.000 minutos de capacidad almacenada, cambia la base. El modelo debe conciliar estimación propia con consumo real del proveedor.

La tarifa comercial necesita cupos de uso. Cobrar solo por pedidos no controla el costo de los visitantes que no compran. Margen por marca = ingreso menos consumo asignado, análisis, soporte y costos operativos atribuibles. Hasta conocer tráfico y permanencia, no hay un precio mínimo defendible.

## 11. Competencia y alternativas recuperadas

El PDF de competencia contiene nueve nombres: YoloCast, Upstream.so, Sprii, Videowise, Channelize.io, LiveMeUp, Mimo Live Sales, VTEX Live Shopping y 1Ecommerce/BeLive. No aporta fuentes para todas las funciones que atribuye; se conserva íntegro, sin elevar esas afirmaciones a hechos verificados.

La investigación del chat añadió SimuLive, EverWebinar, eWebinar, Demio y LiveStreamRecorder. Sirven como referencias distintas de emisión programada, interacción temporal y venta por video. Las páginas y capacidades citadas en el documento histórico no se han auditado completamente de nuevo.

Para infraestructura se compararon YouTube, Vimeo, Cloudflare Stream, Mux y Bunny. El plan terminó proponiendo Stream para los archivos propios. No existe evidencia recuperada de un benchmark comparable entre proveedores en redes móviles colombianas; la selección no demuestra superioridad de carga frente a YouTube.

Los repositorios de referencia fueron Video.js, hls.js, Shaka Player, MediaCMS, Owncast y PeerTube. Son piezas de software, no un producto comercial completo. No se recuperó una auditoría exhaustiva de sus licencias, mantenimiento ni compatibilidad; elegir una dependencia exige esa comprobación posterior.

## 12. Referencias e insumos adicionales

Los ejemplos del chat fueron la página de Andrés, el live móvil de Pancake, el video de YouTube EHZFnid4wC4, Loom y el formulario de Releasit. El análisis de Pancake observó recortes en 320 px y un formulario con subtotal cero antes de seleccionar producto; son observaciones de aquella sesión, no pruebas repetidas hoy.

Se encontraron además en Descargas múltiples HTML de HAM/Live 247, guiones de anuncios en PDF y scripts de comentarios en CSV/XLS. Pueden aportar diseño o contenido al piloto, pero no se asumió que constituyan una aplicación ya desarrollada: Andrés confirmó que la plataforma empieza desde cero. No se ejecutaron esos HTML ni se incorporaron sus archivos automáticamente al diseño.

## 13. Viabilidad y limitaciones concretas

La idea central tiene mecanismos técnicos conocidos para video, formulario y pedidos. La viabilidad comercial y el rendimiento están pendientes de evidencia del piloto. Tres marcas previstas no equivalen a tres clientes comprometidos ni a un resultado de conversión.

El proyecto conserva un antecedente de interés por simular actividad visible. Los planes posteriores exigen mensajes verificables, pero no resuelven toda la presentación de compras, espectadores y comentarios programados. Este dossier conserva esa diferencia; no supone que la decisión se haya cerrado ni emite una conclusión jurídica sobre una pantalla inexistente.

Los datos del pedido, los mensajes publicitarios y los permisos necesitan especificaciones concretas. El material histórico incluye una revisión de riesgos normativos; se preserva como antecedente y no como dictamen jurídico vigente. La propuesta técnica actual es distinguir el origen de las interacciones y evitar usar actividad programada como evidencia comercial de conversiones reales.

## 14. Decisiones abiertas para El Arquitecto

1. [NEEDS CLARIFICATION: ¿Cuántas visitas mensuales y minutos medios de visualización esperamos entre las tres marcas?] Pregunta enviada.
2. [NEEDS CLARIFICATION: ¿El análisis audiovisual/editorial debe estar en la primera entrega o entrar después de validar venta y pedidos?] Pregunta enviada.
3. [NEEDS CLARIFICATION: ¿Se acepta una vigencia definida para reanudar una sesión y una acción explícita para reiniciar desde el gancho?] Propuesta a concretar en la arquitectura.
4. [NEEDS CLARIFICATION: ¿Qué permisos tienen dueño y colaborador en el piloto, y quién puede aceptar hallazgos editoriales?] El archivo corregido modifica el antecedente.
5. [NEEDS CLARIFICATION: ¿Qué presentación pública de los mensajes y contadores programados se aprobará para el piloto?] Hay antecedentes que no son equivalentes.
6. [NEEDS CLARIFICATION: ¿Qué tarifa, margen objetivo y fecha de evaluación fijamos?] El plan corregido pide cifras, pero no las aporta.

Los pendientes no obligan a reentrevistar todo el concepto. Se resolverán con preguntas que cambien el diseño y supuestos explícitos que Andrés pueda aceptar en la presentación final. Antes del blueprint se comprobarán versiones en registros actuales, capacidades de las integraciones y aceptación del diseño completo.

## 15. Brief vigente

- Proyecto: Live 24-7; nuevo, piloto colombiano para tres marcas.
- Orquestación confirmada el 9 de octubre: Hermes coordina todo el proyecto; Orca queda fuera de ese rol. Configuración y ejecutores pendientes de definir.
- Forma: aplicación web con datos separados por marca y compra pública desde móvil.
- Base técnica histórica: TypeScript/Next.js, Supabase, Vercel, Stream y YouTube; sin versiones fijadas.
- Capacidades: campaña, reproducción individual, interacción temporal, producto, contraentrega, Dropi, pedidos, Guía y medición.
- Confirmado hoy: empieza desde cero y conserva el piloto de tres marcas.
- Fuentes adicionales: guía, competencia y plan corregido preservados.
- Pendientes inmediatos: tráfico y momento de incorporación del análisis con IA.
- Estado: profundización; recuperación documental completada, arquitectura final por cerrar.

Para retomar el proceso se puede invocar /architect sobre este dossier. El blueprint se produce después de confirmar la arquitectura; /architect-next corresponde a la posterior ejecución de un paquete de construcción validado.
