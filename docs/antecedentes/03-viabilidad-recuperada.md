> Recuperado el 3 de octubre de 2026 del chat «Analiza plataformas simuladoras de l», del 28 de septiembre de 2026. Documento histórico: conserva afirmaciones y precios de esa conversación; no equivale a una verificación actual ni a una arquitectura aprobada.

# Evaluación de viabilidad — 28 de septiembre de 2026

## Veredicto

**La tecnología es viable. El SaaS completo, tal como está planteado hoy, no está listo para lanzarse a compradores.**

Sí veo viable construir una **prueba acotada** con video vertical, producto, formulario, pedidos y medición. No veo justificado invertir todavía en toda la plataforma: las 3–5 marcas son contactos, ninguna ha confirmado una prueba o un pago, y decidiste mantener compras, espectadores e interacciones ficticias con apariencia de actividad real. Esto último deja un riesgo comercial y jurídico importante sin resolver.

| Dimensión | Evaluación |
|---|---|
| Reproducción y compra móvil | **Viable técnicamente.** Hay proveedores y APIs para construirla. |
| Infraestructura bajo USD 200/mes | **Probable en el piloto de menos de 1.000 visitas**, si se controla el consumo. No es una garantía para planes abiertos. |
| Construcción por ti con IA | **Viable para una prueba pequeña**; el SaaS completo con cuatro pasarelas, IA, múltiples marcas y soporte exige bastante más operación y pruebas. |
| Demanda y disposición a pagar | **No validada.** Hoy hay contactos, no clientes comprometidos. |
| Lanzamiento con actividad ficticia presentada como real | **No lo recomendaría** sin una evaluación jurídica de la experiencia concreta. |

## Lo que sí funciona técnicamente

El comprador puede entrar a una página móvil, ver una grabación que intenta comenzar **sin sonido**, activar el audio, tocar corazones, abrir un formulario y realizar un pedido. Los navegadores permiten generalmente el inicio automático de video silenciado, aunque la página debe resolver los casos en que se bloquee. [Guía de MDN sobre autoplay](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay).

El modo por ID de YouTube también funciona, pero **ofrece un producto distinto**: YouTube [prohíbe cubrir su reproductor insertado](https://developers.google.com/youtube/terms/required-minimum-functionality) con comentarios, corazones o controles propios. La experiencia visual completa requiere subir el archivo a otro servicio de video. Esto ya quedó contemplado en los dos diseños que elegiste.

Clarity es viable como complemento y [Microsoft lo ofrece gratuitamente](https://learn.microsoft.com/en-us/clarity/about-clarity). La retención segundo a segundo debe calcularla nuestra plataforma.

## Números de infraestructura

Tomé [Cloudflare Stream](https://developers.cloudflare.com/stream/pricing/) como ejemplo verificable: cobra **USD 5 mensuales por un bloque de 1.000 minutos almacenados** y **USD 1 por cada 1.000 minutos entregados**. Supuse además [USD 20 de aplicación en Vercel](https://vercel.com/pricing) y [USD 25 de base de datos en Supabase](https://supabase.com/pricing). Es una simulación, no una cotización de arquitectura.

| Escenario | Video entregado | Costo estimado de video | Total ilustrativo con aplicación y base de datos |
|---|---:|---:|---:|
| 1.000 visitas × 10 minutos vistos | 10.000 minutos | USD 15, incluido el bloque de almacenamiento | **USD 60/mes** |
| 1.000 visitas × 60 minutos vistos | 60.000 minutos | USD 65 | **USD 110/mes** |
| 1.000 visitas × tres vueltas completas de 60 minutos | 180.000 minutos | USD 185 | **USD 230/mes** |

Quedan fuera IA, dominios, impuestos, posibles excesos de uso, soporte y tu tiempo. **El presupuesto del piloto puede funcionar, pero las reproducciones y los bucles necesitan límites y alertas.**

También corregiría el modelo de precios del documento anterior. **Regalar 60 pedidos no limita el gasto en video.** Como escenario hipotético, si se convierte el 0,2 % de las visitas y cada visitante ve 10 minutos, conseguir 60 pedidos implica 30.000 visitas y **USD 300 solo en entrega de video** con esa tarifa. Un plan «ilimitado» de USD 100 también puede consumir sus ingresos únicamente en reproducción. La tarifa debe incluir una cantidad definida de minutos vistos o un límite de uso verificable, además de los pedidos.

## El obstáculo principal hoy

No puedo afirmar que una implementación hipotética sea ilegal sin revisar su presentación exacta. Sí puedo decir que **mostrar compradores, espectadores, testimonios o compras inventadas como si fueran reales genera un riesgo alto**. La [SIC evalúa la publicidad según la impresión que recibe un consumidor medio y exige información cierta y comprobable](https://sedeelectronica.sic.gov.co/temas/proteccion-al-consumidor/derechos-y-deberes/Informacion-enganosa). Una [decisión publicada por la SIC en 2026](https://sedeelectronica.sic.gov.co/publicaciones/boletin-juridico/boletin/superindustria-declara-publicidad-enganosa-en-materia-digital-ofrecida-por-youtube-y-ordena-devolver-el-dinero) confirma que un video usado para vender puede examinarse como publicidad.

Tu respuesta fue **«no cambiar»** esa presentación. Por ello, mi recomendación es **no enviar tráfico de compradores a esa versión antes de obtener una evaluación jurídica concreta**. Llamarla «piloto» no elimina el riesgo si compradores reales ven la página.

El flujo de venta también debe cubrir información del producto, constancia del pedido, atención de reclamaciones y tratamiento de nombre, WhatsApp y dirección. Si después la marca inicia mensajes por WhatsApp, su [política exige consentimiento explícito para contactos posteriores](https://business.whatsapp.com/policy/preview?lang=es_LA); el mensaje que inicia voluntariamente el comprador es un flujo diferente.

## Corrección importante sobre pagos

Debo corregir el documento anterior: incluí Stripe entre las integraciones previstas sin verificar suficientemente la ubicación de las marcas. **Colombia no figura en la [lista actual de países donde una empresa local puede abrir una cuenta de Stripe](https://stripe.com/global).** Una empresa constituida en otro país admitido tendría requisitos propios; no debe suponerse que cada marca colombiana podrá conectarlo.

Para compradores en Colombia, [Wompi](https://docs.wompi.co/docs/colombia/widget-checkout-web/) y [PayU](https://developers.payulatam.com/latam/es/docs/integrations/api-integration/payments-api-colombia.html) sí documentan integraciones de cobro. Hay que resolver por separado **el pago del comprador a la marca** y **la suscripción de la marca a tu SaaS**. Implementar cuatro pasarelas antes de tener clientes comprometidos añade trabajo sin probar la demanda.

## Decisión que tomaría

**No construiría ahora la plataforma completa.** Haría primero una prueba operada manualmente por ti para tres marcas: una página móvil por marca, video alojado o insertado, un producto, pedidos por WhatsApp/contraentrega, una pasarela colombiana si hace falta y métricas básicas. Usaría esa prueba para verificar tres cosas:

1. Que al menos **tres marcas** aporten video y envíen tráfico de verdad.
2. Que alguna acepte **pagar un precio definido** después de probar el flujo.
3. Que el costo por marca —incluidos minutos de video y soporte— deje margen a ese precio.

Con menos de 1.000 visitas totales, el piloto puede descubrir fallos y mostrar interés comercial, pero **no dará una prueba estadística sólida de que convierte mejor que la alternativa**.

**Respuesta literal:** **sí es viable construir y probar la idea central; no es viable dar por validado ni lanzar el SaaS completo en su forma actual.** La demanda, el precio y la presentación de actividad simulada son las tres condiciones que hoy impiden darle luz verde comercial.
