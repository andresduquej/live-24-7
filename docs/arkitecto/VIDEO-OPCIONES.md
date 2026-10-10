# Video: opciones de almacenamiento y reproducción

Consultado: 2026-10-09 en páginas oficiales. Estado: comparación de precios; **rendimiento sin medir**.

## Requisito (D-22, D-23)

- Reproducción "exageradamente optimizada", más fluida que YouTube en móviles en Colombia.
- El almacenamiento se cobra a la marca con margen; no limita el diseño.

## Supuestos del cálculo

- Almacenado: 3 marcas × 10 videos × 20 min × 6 meses = 3.600 min.
- Visto: 10 min por visita (sin medir). 1,5 Mbps (720p vertical) → ~0,011 GB/min.

## Tarifas oficiales

| Proveedor | Almacenamiento | Entrega | Fuente |
|---|---|---|---|
| Cloudflare Stream | USD 5/mes por cada 1.000 min | USD 1 por 1.000 min | developers.cloudflare.com/stream/pricing |
| Mux | desde USD 0,0024/min/mes | 100.000 min/mes gratis, luego desde USD 0,0008/min | mux.com/pricing |
| Bunny Stream | desde USD 0,01/GB por región | Sudamérica USD 0,045/GB (red estándar) | bunny.net/pricing/stream, /cdn |
| api.video | desde USD 0,00285/min | desde USD 0,0017/min | api.video/pricing |

"Desde" = el precio real depende de resolución o región; verificar en la cuenta antes de decidir.

## Costo estimado (USD/mes)

| Proveedor | 1.000 visitas | 5.000 visitas |
|---|---:|---:|
| Mux | ~9 | ~9 |
| Bunny Stream | ~6 | ~27 |
| api.video | ~27 | ~95 |
| Cloudflare Stream | ~30 | ~70 |

Cálculo, no factura. Mux sale barato porque 50.000 min entregados caben en su franja gratuita de 100.000.

## Optimización (independiente del proveedor)

- Reproductor propio ligero (HLS nativo / hls.js) en vez del iframe de YouTube.
- Imagen de portada inmediata, preconexión al CDN y primer segmento precargado.
- Arranque en calidad baja y subida adaptativa; segmentos cortos.
- Video vertical codificado para móvil.

## Prueba antes de decidir (propuesta)

Subir el mismo video a Mux, Bunny y Cloudflare Stream; compararlos con YouTube en 4G simulado y teléfonos reales en Colombia.

| Métrica | Meta propuesta |
|---|---|
| Tiempo hasta el primer cuadro | < 1,5 s en 4G |
| Pausas por carga (rebuffering) | < 1 % del tiempo visto |
| Peso de la página antes del video | < 300 KB |
| Comparación | Mejor que YouTube en las tres |
