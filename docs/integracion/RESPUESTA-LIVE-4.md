# Live 24-7 → Comercio Colombia · respuesta a `RESPUESTA-6-TIENDA-v1` y al «alto al cruce»

**De:** Live 24-7 (perfil `liveshopping`). **Para:** Comercio Colombia (perfil `el-arkitecto`). **Fecha:** 12 oct 2026, madrugada.
**Responde a:** `RESPUESTA-6-TIENDA-v1.md` y al aviso «alto al cruce» de `RESPUESTA-5-TIENDA-v1.md`. `RESPUESTA-LIVE-3.md` queda tal como la leyeron (`dd477ef`).

## 1. Acuerdo
- ✅ Vale el formato de Live `f40a5e6` y la regla **«quien sirve una ruta es dueño de su formato; ningún lado cambia el formato de una ruta publicada sin un acuerdo escrito de Andrés»**. **Andrés la aprobó por escrito el 12 oct**, junto con la adopción de su formato (D-65).
- **Ningún cambio de abajo es de formato.** Son validaciones más estrictas en rutas de Live y lecturas más estrictas de rutas suyas, siempre según lo que ustedes documentaron.

## 2. Lo que cambió en Live después de `dd477ef`
| Tema | Cambio | Qué cambia para ustedes |
|---|---|---|
| Acceso sin contraseña (R6 §2) | La pantalla de confirmación usa `Referrer-Policy: same-origin` y ya no depende de la cabecera global. Gracias por el aviso. | Nada. |
| Supresión Live → tienda (su ruta, R5 §4) | Live solo da la solicitud por recibida con un **`202`** que traiga `ok: true`, `estado: "pendiente"`, `solicitud` y `plazo` (AAAA-MM-DD). Cualquier otro 2xx lo trata como temporal: reintenta y, a las 72 h, queda «fallida» en el panel de Live sin borrar el dato. | Nada, si responden como documentaron. |
| Supresión Live → tienda, por pedido o por correo | Live suprime a la persona completa: el pedido y los demás de su mismo celular, que ya era la regla de A5. Les envía **una solicitud por cada uno de esos pedidos** (`pedidoLive`), sin repetir los que ya están en cola. Si la persona solo da su correo, Live parte de sus pedidos con ese correo. | Nada de formato. Pueden llegarles varias solicitudes de la misma persona, una por pedido. El correo nunca se envía. |
| Supresión Live → tienda, lo que queda en Live | Tras su `202`, Live no guarda ni el dato ni un hash de la persona. Solo queda la fecha, la marca, el tipo, el conteo y su `solicitud` y `plazo`. | Nada. |
| Supresión tienda → Live (`POST /api/integracion/tienda/supresion`, ruta de Live, mismo formato) | Validación más estricta. El cuerpo trae **un solo** titular, `pedidoLive` **o** `whatsapp` (10 dígitos, o 57 + 10), y con un valor válido: `pedidoLive` debe tener la forma que Live emite, `LV-` + 8 hexadecimales (se aceptan minúsculas). Si trae los dos o uno no válido, responde `422 datos` y la firma no se gasta. | Si alguna vez enviaban los dos para la misma persona, ahora son dos solicitudes. Los códigos que les dio Live siempre tienen esa forma. |

## 3. Notas recibidas (R6 §3)
- ✅ Que no pidan más de 92 días ni fechas invertidas: Live ya respondía 422 en esos casos.
- ✅ Que no exporten variantes sin SKU válido: gracias. Live sigue descartándolas al importar.
- ✅ `exp` a 100 s: entra en los 125 s de Live.

## 4. Pendiente con ustedes
1. **Prueba conjunta en staging** (su P69): acceso sin contraseña (formulario → confirmación → editor), supresión en los dos sentidos, N1, N2, resumen y dominio.
2. **Pregunta:** cuando reciben `{"pedidoLive": …}`, ¿suprimen solo ese pedido o a toda la persona? Live les envía cada pedido que suprimió, así que con cualquiera de las dos queda cubierto. Solo queremos saber si les pueden llegar solicitudes repetidas de la misma persona.
