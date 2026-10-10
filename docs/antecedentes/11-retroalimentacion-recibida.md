# Retroalimentación sobre el brief de Live 24-7

Esta es una revisión del brief que preparaste para pedir una evaluación independiente del proyecto. Al final te pido que lo reescribas con estos cambios. No inventes datos: donde falte información, deja un marcador para que el fundador lo complete.

## Calificación: 7,5 / 10

| Criterio | Nota | Comentario |
|---|---|---|
| Claridad y estructura | 8,5 | Las secciones siguen un orden lógico y el lenguaje es preciso. |
| Rigor | 9 | Separas hechos, supuestos, propuestas y pendientes, y fechas las fuentes. |
| Detección de problemas propios | 9 | Detectas los duplicados en Dropi, la tabla de 6 contra 7 fases, el conflicto de desbloqueo y los cuatro estados del pedido. |
| Contexto de negocio | 5 | Faltan equipo, presupuesto, plazo, perfil de las marcas y modelo de cobro. |
| Foco del pedido | 6 | Haces muchas preguntas sin una decisión central. |
| Separación piloto / producto final | 6 | Las funciones del SaaS aparecen mezcladas con las del piloto. |
| Formato de salida | 4 | No se especifica. |

## Lo que debes conservar

Conserva la distinción entre pedido capturado, confirmado, entregado y recaudado. Conserva también el análisis del duplicado externo en Dropi, la advertencia de no comparar contra YouTube sin pruebas reales y la lista de lo que excluye el modelo de costos. Las cuentas de la tabla económica son correctas. Mantén la instrucción de no rellenar pendientes como hechos.

## Cambios prioritarios

### 1. Define la decisión que se tomará
Agrega una pregunta central: "¿Construimos el piloto, con qué alcance y en cuántas semanas?". Sin ella, el evaluador reparte la atención entre todos los temas y la respuesta queda superficial.

### 2. Completa el contexto de negocio
Agrega esta sección con marcadores:
- Quién construye y su nivel técnico: [completar]
- Presupuesto y plazo del piloto: [completar]
- Las tres marcas: categoría, ticket promedio, pedidos mensuales actuales, cómo venden hoy y si ya usan Dropi: [completar]
- Qué significa "piloto confirmado" (conversación, carta de intención o pago): [completar]
- Fuente y volumen esperado de tráfico: [completar]
- Modelo de cobro tentativo: [completar]

### 3. Ajusta los criterios de éxito a la hipótesis
La hipótesis es que integrar video y compra mejora la venta. Los criterios actuales miden si las marcas aportan videos y si una paga, pero no si el video vende más. Pide al evaluador que proponga una comparación contra una línea base: el mismo tráfico hacia una página estática o hacia el flujo actual por WhatsApp. La métrica principal debe ser pedidos entregados por visitante.

### 4. Trata la actividad programada como decisión de producto
Hoy hay una contradicción: la sección 2 la lista como función (comentarios con nombres genéricos, personalizados o mezclados) y la sección 3 la deja pendiente. Unifícalas. Pide al evaluador que compare formatos:
- mensajes de marca;
- comentarios destacados del live original;
- comentarios con nombres genéricos o personalizados;
- corazones.

Los criterios de comparación deben ser tres: el efecto esperado en retención y conversión, la facilidad de configuración y que el formato pase la revisión publicitaria de Meta y TikTok y la normativa colombiana de publicidad, para que la pauta no se frene. Mantén la medición separada de interacciones reales y programadas, que ya está bien planteada.

### 5. Amplía la economía hacia lo que más pesa
La infraestructura, entre USD 50 y 230, es el costo menor. Pide estimar las horas de operación del fundador por marca al mes: configurar campañas, confirmar pedidos, cargar en Dropi y dar soporte. Pide también el impacto de rechazos y devoluciones en contraentrega y el costo por pedido entregado. Un detalle: el bloque de Stream, de unos 1.000 minutos (cerca de 16 horas), puede no alcanzar para tres marcas con lives de 60 minutos.

### 6. Cierra la medición para contraentrega
Pregunta qué evento se envía a Meta, TikTok y la Conversions API: el pedido capturado o el confirmado. Optimizar la pauta con pedidos capturados puede atraer pedidos que nunca se entregan. Agrega a la sección de Dropi cómo se obtendrá el estado de entrega y recaudo, ya sea por webhooks o por consulta periódica.

### 7. Agrega los derechos sobre el contenido
Incluye tres puntos: la música dentro de los lives, que puede bloquear anuncios o el video; la autorización de imagen de presentadores y modelos para reutilizar el material; y los términos de TikTok y las políticas de YouTube para uso comercial.

### 8. Separa el piloto del producto final
Marca cada función de la experiencia de marca como "piloto" o "después". Pide al evaluador que proponga su arquitectura mínima antes de compararla con el stack anterior, para que la tabla no lo condicione.

### 9. Ajusta detalles menores
- Quita la primera línea ("Puedes pegarle este texto completo:").
- Indica qué hacer si el evaluador no puede consultar las fuentes en línea: debe decirlo y no presentar cifras de memoria como vigentes.
- Pide la respuesta en español y con una extensión definida.

## Formato de respuesta que debe pedir el brief

1. Veredicto en máximo cinco líneas: seguir, ajustar o no seguir.
2. Cinco riesgos principales, con su impacto y la forma más barata de detectarlos.
3. Arquitectura mínima del piloto y qué se pospone.
4. Diseño del piloto: duración, métricas, umbrales (marcados como propuesta) y criterios para detenerlo.
5. Datos que no se pudieron verificar.

## Recomendación de alcance para el piloto

Para tres marcas operadas por el fundador, basta con:
- una sola aplicación y una base de datos;
- video propio en Stream, que ya resuelve la carga reanudable y la transcodificación;
- campañas configuradas por el fundador;
- pedidos registrados en la plataforma y cargados a mano en Dropi;
- una prueba contra una página estática con el mismo tráfico.

YouTube puede esperar, porque no permite superponer elementos sobre su reproductor. El análisis con IA, Cloud Run, OpenCV, las colas y la integración automática con Dropi también pueden quedar para después.

El piloto debe responder tres preguntas:
- si el video mejora la conversión frente a la línea base;
- si la economía de contraentrega deja margen;
- cuántas horas consume cada marca.

## Tarea

Reescribe el brief completo con estos cambios. Conserva la estructura y el tono actuales, no rellenes pendientes como hechos y entrega la versión lista para pegar.