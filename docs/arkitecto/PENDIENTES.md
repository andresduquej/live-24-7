# Pendientes

| ID | Pendiente | Bloquea | Dueño |
|---|---|---|---|
| P-01 | Dropi: token de integración responde 401 "Access denied" desde IP 181.128.46.152. Hipótesis no verificada: restricción por IP/servidor de la tienda. Probar desde el servidor de andresduquelabs.com o preguntar a soporte@dropi.co. | Envío automático a Dropi (tienda de bebés) | Andrés |
| P-02 | Confirmar que el token expuesto en captura fue revocado (integración "prueba hermes"). | Seguridad | Andrés |
| P-04 | Proveedor de IA para el análisis de videos y su precio verificado. | A6, costo | Arkitecto |
| P-06 | Conservación de datos de compradores (videos: 6 meses, D-18). | A5, A7 | Andrés |
| P-07 | Stack definitivo dentro de USD 100/mes. | Inicio de construcción | Arkitecto → aprobación Andrés |
| P-09 | Material real de las marcas (videos, productos, WhatsApp). | Prueba con datos reales | Andrés |
| P-10 | andresduquelabs.com está en Hostinger (cabecera platform: hostinger). Confirmar plan contratado: si incluye VPS/Node puede reducir costo. | Stack (P-07) | Andrés |
| P-11 | Prueba comparativa de video (Mux, Bunny, Cloudflare Stream vs YouTube) con cuentas de prueba. Ver VIDEO-OPCIONES.md. | Elección de proveedor de video | Arkitecto (requiere cuentas de Andrés) |
| P-12 | Claves Mux: guardadas pero Mux responde 401 (parece Signing Key, no Access Token). Falta también un live real vertical. | Medición de fluidez | Andrés |
| P-13 | Anti-bots (Turnstile u otro) si aparece spam. Pedidos y límite persistente: ✅ hechos. | Uso con compradores reales | Arkitecto |
| P-15 | Aplicar el esquema en Supabase real: ver GUIA-ACTIVAR-BD.md. | Guardar pedidos | Andrés → Arkitecto |
| P-17 | Medir arranque con un live real en Mux (meta < 1,5 s en 4G). Si no se cumple: segmentos más cortos / precarga del primer segmento. | D-23 | Arkitecto (requiere Mux + video) |
| P-20 | ✅ Cerrado por P-23 (migración `20261011000003_admin_security`: revocación de sesiones en la base) y A16-01. | Seguridad | — |
| P-21 | Confirmar plazos de conservación (intentos 1 d, eventos 180 d, anonimizar pedidos cerrados a 365 d) y programar `purge_old_data()` a diario. | A7 / Ley 1581 | Andrés → Arkitecto |
| P-22 | Alojamiento: **Hostinger** (D-72). Al desplegar: `TRUSTED_PROXY=nginx` si va detrás de nginx (el código acepta `vercel` o `nginx`), `APP_ORIGIN=https://live.andresduquelabs.com` e `IP_HASH_SALT`. Depende de P-53. | Seguridad | Arkitecto |
| P-24 | Agregados diarios de métricas si se superan ~250 mil eventos/mes (hoy 90 d con 1 M eventos = 2,7 s, con caché de 60 s). | Rendimiento | Arkitecto |
| P-25 | Mencionar la cookie técnica de medición (`lv_s`) en el aviso de privacidad de las landings (Ley 1581). | Aviso legal | Andrés |
| P-26 | YouTube: ✅ video vertical real EHZFnid4wC4 probado (sin marcas de YouTube, sin anuncios ni subtítulos, final propio). Falta: velocidad en celular real 4G. Nota: en Studio la casilla se llama «Permitir incorporación» (sección Licencia). | Validar D-32 | Andrés → Arkitecto |
| P-25b | Aviso de privacidad: incluir el reproductor de YouTube (youtube-nocookie) además de la cookie lv_s. | A-007 | Andrés |
| P-27 | Notificación automática del pedido al WhatsApp de la tienda sin que el comprador toque nada: requiere WhatsApp Business API (Meta) o un correo/Telegram a la tienda. | D-36 | Andrés decide canal |
| P-28 | ✅ Cerrado por D-47, D-51 y D-56. Ideas de las referencias (ILP / HAM LATAM) pendientes: contador de espectadores, ícono WhatsApp y corazones en la barra, tarjeta flotante del producto, ventana de oferta con cuenta regresiva, fotos del producto en la hoja. (Packs con talla/color: hecho, D-37.) | Referencias de Andrés | Andrés prioriza |
| P-29 | Contactos (leads): borrado a petición ✅ por pedido, WhatsApp (D-67) o **correo** (D-68) en /admin/supresion. Queda solo el plazo de conservación, que va con P-21 (Andrés). | D-35 | Andrés (con P-21) |
| P-30 | Contactos: confirmar el número o correo (doble opt-in) antes de usarlo en remarketing; hoy cualquiera puede inscribir el dato de otra persona. | A-008 H-06 | Andrés decide canal (con P-27) |
| P-31 | Integración con Comercio Colombia: formatos acordados (la tienda adopta `f40a5e6`, RESPUESTA-6; la tienda comprobó contra el código real de Live: 10/10). Falta la **prueba conjunta en staging** (P69 de la tienda), que requiere desplegar Live (P-22). | RESPUESTA-6 | Live + Comercio Colombia |
| P-32 | Píxeles: Andrés debe dar los IDs (Meta, TikTok, GA4, Google Ads) y los tokens de la API de conversiones (se guardan en ~/.config/live247, nunca en el chat). Probar con «Probar eventos» de Meta y TikTok. | D-43 | Andrés |
| P-33 | Aviso de privacidad / cookies: debe mencionar los píxeles de Meta, TikTok y Google y la cookie lv_s (amplía P-25). | D-43 | Andrés |
| P-34 | Integración Pancake: (1) probar en Pancake la integración nativa Dropi (pedido creado en POS → ¿llega a Dropi? ¿vuelve la guía?); (2) crear pedido por API POS (`POST /shops/{id}/orders`, api_key de tienda = acceso admin total) con cola outbox + dedupe por custom_id; (3) confirmación WhatsApp: secuencia POS→Botcake por estado o send_flow de Botcake con botones → nuestro backend → PUT estado POS. Requiere: tienda/página de prueba, api_key en ~/.config/live247, plantilla utility aprobada, Botcake Pro + WABA. Informes en investigaciones/pancake/. | Andrés | Andrés |
| P-35 | ✅ Texto por defecto del pedido: «Autorizo a {marca} … para contactarme por WhatsApp para confirmarlo …» (campañas nuevas; las existentes conservan el suyo). La validez legal la revisa cada marca (P-46). | D-42 | — |
| P-36 | ✅ Implementado (L-A a L-F): SKU por variante, outbox, política de la tienda, consulta de estados, supresión firmada en los dos sentidos y simulador. L-1/L-2 resueltos con N2 (recargos por talla, upsell con `precioOferta`; RESPUESTA-5 §2–§3). Solo falta la prueba conjunta en staging (P-31). | Contrato v1 | — |

| P-38 | Botcake: Andrés crea el flujo con la plantilla de WhatsApp aprobada (variables {{link}}, {{producto}}, {{marca}}) y da el ID del flujo; el token y el ID de la página se guardan en ~/.config/live247 (BOTCAKE_PAGE_<CLAVE>, BOTCAKE_TOKEN_<CLAVE>). Probar con un número propio que nunca escribió (envío a número nuevo: PROBABLE según la documentación). | D-52 | Andrés |
| P-39 | Aviso de privacidad: mencionar que los mensajes del chat se guardan y que los números que se escriben ahí solo se usan con autorización. Definir cuánto tiempo se guarda el chat (propuesta: 180 días) y agregarlo a la purga. | D-52 | Andrés |
| P-40 | Números escritos en el chat SIN autorización: hoy se ven en el panel (con aviso) y no se automatizan. Si Andrés quiere escribirles a mano, es riesgo Ley 1581 / política de WhatsApp: decisión suya. | D-52 | Andrés |
| P-41 | ✅ Cerrado por D-67: canal en /admin/supresion y reenvío a `POST /integracion/live/supresion` (RESPUESTA-5 §4), probado contra el simulador. Falta la prueba conjunta en staging. | A-010 | Arkitecto / Tienda |
| P-42 | ✅ Decidido (D-72): **no** se verifica el número antes de que Botcake escriba, por ahora. Andrés acepta el riesgo de A11-01. Revisar si aparecen quejas o si Meta lo exige. | A-011 | — |
| P-43 | ✅ Cerrado por D-54. Andrés: envío en pedidos del live (P51 de la tienda). Recomendado: envío incluido en pedidos con origen live (el comprador aceptó un total sin envío). Si no, la tienda responde 409 total_distinto en zonas con envío > 0. | RESPUESTA-2 | Andrés |
| P-44 | ✅ Cerrado por la decisión 8 de Andrés (RESPUESTA-4 §6): el precio del upsell lo define la tienda y Live lo importa del catálogo (D-63). No se vuelve a preguntar. | RESPUESTA-2 | — |
| P-45 | ✅ Cerrado: la tienda implementó N1 y N2 (RESPUESTA-5 §2) y Live los consume (D-63, D-65). Falta la prueba conjunta en staging. | RESPUESTA-LIVE-2 §5 | Tienda → Arkitecto |
| P-46 | Andrés: revisar el texto de autorización de las campañas que tienen texto propio (debe mencionar la medición de anuncios si hay píxeles con API de servidor, D-57) y su aviso de privacidad. | A12-04 | Andrés |
| P-47 | ✅ Hecho (errores con aria-describedby y foco, foco en gracias, selector de color 16 px). Accesibilidad del checkout (A12-09): errores conectados a lectores de pantalla, foco en la ventana de gracias, selector de color del editor en iOS. | A-012 | Arkitecto |
| P-48 | ✅ Decidido (D-72): si la tienda no responde y no se conocen sus zonas, se toma el pedido; si la tienda no envía allá, responde 422 y Live muestra «Avisar al cliente». Es el comportamiento actual; las zonas conocidas valen hasta 7 días (A16-02). | A-016 | — |
| P-49 | ✅ El editor muestra en solo lectura, en «Zonas de envío», las zonas sin envío de la tienda (o «La tienda no respondió» / «envía a todo el país»); el operador y el editor de esa marca. ⏳ auditoría en A-019. | A-016 | — |
| P-50 | 🔄 Secreto generado (D-72) en `~/.config/live247/tienda-sso.env` (`TIENDA_SSO_ROPADEMO`, 64 hex, 600). Falta que **Andrés** lo copie al `.env` de la tienda como `LIVE_SSO_SECRETO` (mismo valor; nunca en un chat) y que se cargue en el entorno de Live al desplegar. | D-65 | Andrés |
| P-51 | ✅ Andrés aprobó por escrito la regla de formatos y D-65 (D-72). Se avisa a la tienda en `RESPUESTA-LIVE-4` §1. | RESPUESTA-6 | — |
| P-52 | ✅ A-018 evaluada y corregida (5/5 aceptados, D-71, migración 21). ⏳ **A-019**: correcciones de A-018 + P-49. La tienda debe responder cómo trata `pedidoLive` (`RESPUESTA-LIVE-4` §4.2). | A-017 | Arkitecto |
| P-53 | Plan de despliegue en Hostinger (D-72), a definir con Andrés según el plan contratado (P-10). Live necesita: un proceso Node permanente (ciclos de pedidos, supresiones y dominios cada 15 min, sin modo «serverless»); la base (Supabase real, P-15, o Postgres + PostgREST); un proxy que fije `x-forwarded-for` (`TRUSTED_PROXY=nginx`), y **certificados HTTPS para los dominios propios de las marcas**, que en Vercel eran automáticos y en Hostinger hay que resolver. | D-72 | Arkitecto → Andrés |
