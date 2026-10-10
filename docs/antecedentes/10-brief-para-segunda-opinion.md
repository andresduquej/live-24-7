# Live 24-7 · Brief para evaluación independiente

**Decisión central: ¿Construimos el piloto, con qué alcance y en cuántas semanas?**

Responde en español, entre 900 y 1.300 palabras. Evalúa con franqueza; distingue hechos, supuestos, recomendaciones y datos pendientes. No escribas código. Si no puedes consultar fuentes actuales, dilo y no presentes precios, capacidades o normas de memoria como vigentes. Propón primero tu arquitectura mínima; después contrástala con el stack anterior.

## 1. Idea y estado

Convertir grabaciones de lives de TikTok en páginas de venta móviles: video, producto, formulario y pedido desde una URL propia.

El fundador confirmó empezar desde cero con tres marcas en Colombia. Esa confirmación corresponde al alcance previsto; no acredita que las marcas hayan aportado contenido, tráfico o dinero. La aplicación no está desarrollada y la arquitectura definitiva sigue abierta.

La hipótesis es que integrar video y compra mejora las ventas frente al recorrido actual. Todavía no se ha demostrado. El futuro SaaS sería una etapa posterior a validar conversión, economía y carga de operación.

**Orquestación confirmada por Andrés el 9 de octubre de 2026:** Hermes orquestará todo el trabajo del proyecto: planificación, coordinación del desarrollo y seguimiento de la validación. Orca queda fuera de ese rol. Esta es una decisión sobre cómo se ejecutará el proyecto; no convierte a Hermes en una dependencia de la aplicación ni confirma una configuración técnica ya instalada.

## 2. Contexto de negocio pendiente

- Orquestador del proyecto: **Hermes** (confirmado).
- Agentes o personas que implementarán bajo la coordinación de Hermes, disponibilidad semanal y nivel técnico: [completar].
- Entorno de ejecución, herramientas, accesos y configuración de Hermes: [completar].
- Equipo o apoyo externo disponible: [completar].
- Presupuesto total de construcción y operación: [completar]. El objetivo anterior de infraestructura era menos de USD 200 mensuales; no equivale al presupuesto completo.
- Plazo deseado y fecha máxima de evaluación: [completar].
- Marca 1: categoría, ticket promedio, pedidos mensuales, tasa de entrega/rechazo/devolución, flujo actual de venta y uso de Dropi: [completar].
- Marca 2: mismos datos: [completar].
- Marca 3: mismos datos: [completar].
- Compromiso real de cada marca: conversación, intención escrita, contenido aportado, tráfico comprometido o pago: [completar].
- Fuente de tráfico, presupuesto publicitario, visitas esperadas y visualización media: [completar].
- Modelo de cobro tentativo, tarifa y quién paga publicidad, video y soporte: [completar].
- Número de videos y versiones conservadas por marca: [completar].

Usa escenarios explícitos cuando falten cifras. No inventes un equipo, clientes confirmados, plazos defendibles ni un volumen de tráfico.

## 3. Piloto propuesto y experiencia

Este recorte es una recomendación a evaluar, no una sustitución ya aprobada de los requisitos anteriores.

| Función | Piloto mínimo propuesto | Producto posterior |
|---|---|---|
| Configuración | Fundador configura marcas, campañas y productos. | Panel autónomo de marcas, colaboradores e invitaciones. |
| Video | Archivo propio en Stream; punto inicial y reproducción silenciada. | YouTube y más proveedores. |
| Reproducción | Sesión individual; evaluar repetición manual o bucle. | Reglas avanzadas de reanudación y múltiples modos. |
| Venta | Producto principal, formulario, flete válido y contraentrega. | Variantes complejas, ofertas adicionales y pagos anticipados. |
| Pedidos | Registro interno, estados y exportación. | Automatizaciones y API pública. |
| Dropi | Carga y seguimiento manuales por operador. | Cotización, creación y seguimiento por API. |
| Interacción | Elegir un formato después de comparar sus efectos y riesgos. | Editor de mensajes y nombres con configuración avanzada. |
| Calidad | Checklist humano basado en la guía. | Análisis audiovisual y editorial con IA. |
| Medición | Embudo y resultado comercial por campaña y variante. | Integraciones publicitarias avanzadas y automatización. |
| Operación | Acceso del operador, aislamiento por marca, protección del formulario y errores visibles. | Roles más amplios, facturación SaaS y expansión regional. |

El comprador abre una URL desde el teléfono, reproduce el video y activa el sonido, consulta el producto y completa nombre, WhatsApp y dirección. Debe conocer el envío y el total antes de confirmar. Recibe una referencia y puede iniciar WhatsApp con el resumen.

Si la operación manual no puede ofrecer una tarifa vigente antes de confirmar, la captura será una solicitud pendiente de cotización; no se contará como pedido confirmado. Define cuál de esos recorridos sirve para el experimento.

No se requiere cuenta del comprador, chat público, emisión real ni un canal sincronizado. Computador y tableta tendrán una vista básica usable. Se contemplan pruebas a 320, 375 y 430 px.

## 4. Hipótesis y diseño de validación

Propón una comparación dentro de cada marca entre video con compra integrada y una página estática o su recorrido actual por WhatsApp. Mantén comparables tráfico, producto, precio y oferta; explica la asignación de visitantes y las diferencias que impedirían atribuir resultados al video.

Métrica principal propuesta: **pedidos entregados por visitante elegible asignado a cada variante**. Define denominador, ventana de entrega, atribución y tratamiento de visitantes recurrentes, bots y pedidos duplicados. Conserva por separado capturado, confirmado, entregado y recaudado.

Métricas complementarias: margen por visitante y por pedido entregado, costo publicitario por entrega, rechazo/devolución, consumo de video y horas de operación por marca.

Propón duración, muestra, mejora mínima relevante y criterios de parada. Todos los umbrales serán propuestas, no acuerdos. Con poco tráfico, explica qué aprendizaje operativo es posible y qué conclusión estadística no puede sostenerse.

Que una marca pague valida disposición a pagar; no demuestra por sí solo que el video convierte mejor. Exige también evidencia comercial y operativa.

## 5. Actividad programada como decisión de producto

Compara estos formatos antes de incluirlos:

- Mensajes identificados como enviados por la marca.
- Comentarios destacados del live original, con procedencia y permisos.
- Comentarios programados con nombres genéricos o personalizados.
- Corazones automáticos y corazones reales.

Evalúa efecto esperado sobre retención y conversión —como hipótesis—, trabajo de configuración y compatibilidad de las piezas concretas con las políticas de Meta/TikTok y la normativa colombiana aplicable.

No prometas aprobación publicitaria ni validez jurídica por elegir una etiqueta. Examina anuncio, página de destino, mensajes y contadores como experiencia completa. Diferencia simulación presentada como real de contenido identificado por su origen. Mantén separadas las métricas de actividad real y programada.

## 6. Video, logística y medición de contraentrega

Cada visitante comenzaría desde un inicio configurado. Los eventos programados deben seguir el reloj del reproductor. Siguen pendientes la vigencia del progreso recordado y las reglas de reinicio.

YouTube formaba parte del alcance anterior; el recorte propone posponerlo. Sus restricciones sobre superposiciones fueron revisadas el 3 de octubre de 2026. No hay una prueba que demuestre que la nueva experiencia reproduce mejor que YouTube en redes colombianas.

El esquema público de Dropi consultado entonces documentaba cotización y creación de órdenes, pero no un campo de transportadora en el cuerpo público de creación. No se probó una cuenta real. Una integración futura requiere comprobar permisos, productos, cobertura, tarifas, seguro, recaudo y reconciliación.

Conservar este fallo de diseño: una clave única interna no evita duplicados externos si Dropi acepta el pedido y luego se pierde la respuesta. Propón una solución cuando se automatice.

Define cómo se obtendrán entrega, devolución y recaudo: registro manual respaldado por Dropi durante el piloto o, posteriormente, webhooks/consulta periódica si se verifica su disponibilidad. No presupongas endpoints de seguimiento.

Decide qué estados o eventos enviar a Meta, TikTok y, si se justifica, Conversions API. Distingue señal de optimización publicitaria de medición financiera. Evalúa el equilibrio entre señal temprana abundante y calidad de entrega; no conviertas pedido capturado en dinero cobrado. Prevé deduplicación entre navegador y servidor si se usan ambos.

## 7. Economía y operación

El modelo anterior, con tarifas consultadas el 3 de octubre de 2026, suponía USD 50 de base y USD 0,001 por minuto entregado. Daba USD 60, 110, 150 o 230 para 10.000, 60.000, 100.000 o 180.000 minutos, respectivamente.

Excluía IA, procesos, originales privados, dominios, impuestos, excedentes, desarrollo, publicidad y soporte. La arquitectura mínima puede cambiar esos costos; reestímalos.

Stream se volvió a consultar el 4 de octubre: USD 5 por cada 1.000 minutos de capacidad almacenada y USD 1 por cada 1.000 minutos entregados. La precarga puede facturarse; repetir desde caché del navegador no implica nueva entrega. Tres videos de 60 minutos ocupan 180 minutos. La capacidad necesaria depende del catálogo y sus versiones, no del número de marcas por sí solo.

Estima horas del fundador para preparar campañas, confirmar pedidos, cargar y conciliar Dropi, resolver incidencias y dar soporte. Separa setup inicial de operación recurrente y asigna un costo por hora marcado como supuesto.

Calcula costo por pedido entregado y margen por marca incorporando pauta, consumo, operación, fletes y costos de rechazo/devolución. Identifica quién asume cada partida. La comparación debe medir también esos costos en el recorrido de control.

## 8. Contenido, datos y calidad

Incluye verificación de derechos sobre música, imagen de presentadores/modelos, comentarios y testimonios reutilizados, y condiciones aplicables de TikTok/YouTube al uso comercial. No presupongas que poder descargar o insertar concede todos los permisos.

La captura de nombre, teléfono y dirección exige definir autorización, finalidades, conservación, acceso y responsabilidades entre marca y plataforma. La protección anti-bots y los límites de envío no garantizan ausencia de fraude.

Existe una guía propia de Live Selling con siete fases. Su tabla porcentual enumera seis y suma el 100 %; debe corregirse antes de automatizarla. El piloto puede usar revisión humana.

El análisis con IA posterior tendría evidencias temporales y recomendaciones. Muestrear fotogramas no verifica todos los segundos; temperatura baja no garantiza reproducibilidad. Hay dos antecedentes contradictorios sobre quién puede ignorar un bloqueo: fundador o marca. Separa valoración editorial de requisitos indispensables para confirmar una venta.

## 9. Stack anterior y producto futuro

Después de diseñar tu mínimo, compáralo con la propuesta anterior: Next.js/TypeScript/Tailwind, Vercel Pro, Supabase PostgreSQL/Auth, Stream, YouTube, Supabase Queues, Vercel Cron, Cloud Run Jobs, FFmpeg/OpenCV, original privado en R2 o Supabase Storage, IA y Sentry.

No hay versiones fijadas. Evalúa qué servicios necesitan existir ahora. YouTube, IA, Cloud Run, OpenCV, colas e integración automática con Dropi son candidatos a posponerse. La subida de archivos grandes no debe atravesar las rutas web.

Autoservicio, suscripciones, API pública, captura automática de TikTok, EFI Commerce, Ecuador y Perú corresponden a fases posteriores.

## 10. Respuesta requerida

1. Veredicto en máximo cinco líneas: seguir, ajustar o no seguir.
2. Cinco riesgos principales: impacto y prueba más barata para detectarlos.
3. Arquitectura mínima del piloto, alcance pospuesto y comparación posterior con el stack anterior.
4. Diseño del piloto: semanas, métricas, umbrales propuestos, costo y operación estimados, criterios para detenerlo.
5. Datos que no se pudieron verificar y los datos del fundador que cambiarían el veredicto.

Cierra con una recomendación concreta sobre qué construir primero y qué evidencia permitiría invertir en la siguiente fase.

Fuentes de partida, que deben verificarse según el alcance: [Cloudflare Stream](https://developers.cloudflare.com/stream/pricing/), [Vercel](https://vercel.com/docs/plans/pro-plan), [Supabase](https://supabase.com/pricing), [YouTube](https://developers.google.com/youtube/terms/required-minimum-functionality), [Dropi](https://api.dropi.co/integrations/documentation#/), [política publicitaria de TikTok](https://ads.tiktok.com/resources/help/article/tiktok-ads-policy-misleading-and-false-content?lang=en) y [normas publicitarias de Meta](https://transparency.meta.com/policies/ad-standards/). Si alguna fuente no es accesible, identifícala; no reemplaces esa verificación por certezas inventadas.
