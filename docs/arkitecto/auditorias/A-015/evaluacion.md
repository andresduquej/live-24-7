# A-015 · Evaluación (informe de Codex `informe-codex.md` + evidencia parcial `parcial.md`)

Versión auditada: `04acd23` (A-015c, Codex, solo lectura). Corregido en `main` (ver commit de esta evaluación).

| # | Severidad | Decisión | Corrección | Evidencia |
|---|---|---|---|---|
| A15-01 | Alto | ✅ Aceptado | El permiso de `/api/oferta` lleva el **hash** de una cookie HttpOnly aleatoria del visitante (`lv_o`: 32 bytes, `Path=/api`, `SameSite=Lax`, 25 h, `Secure` en https). `/api/solicitudes` exige esa misma cookie; sin ella (o con otra) el pedido se cobra con el precio de después. Los permisos viejos (sin visitante) dejan de valer; el navegador los descarta (`lv_offer2_`). | Prueba primero en rojo (`flash.test.ts`: 2 nuevas fallaron, luego 6/6). HTTP: con su cookie 201 a $99.900; sin cookie 409 «ahora es $119.900»; con cookie de otro 409; aceptando $119.900 201. Navegador: `lv_o` HttpOnly en `/api`, invisible para `document.cookie`; pedido desde la página 201 a $99.900. |
| A15-02 | Bajo | ✅ Aceptado | `POST /api/integracion/sso` ya no emite `lv_admin`: valida, gasta el nonce y deja una **sesión pendiente** firmada (cookie `lv_sso`, 5 min, `Path=/api/integracion/sso`). `GET /api/integracion/sso/confirmar` muestra la marca, el destino y **avisa si hay sesión del operador u otra marca abierta** («se cerrará aquí»; el operador puede «Seguir como operador»). `POST /confirmar` exige mismo origen, el `jti` del formulario igual al de la cookie y un solo uso; revoca la sesión anterior y responde 303 al editor. Hecho junto con el formato de la tienda (RESPUESTA-5 §6, D-65). | `sso.test.ts` primero en rojo (4/4 fallaron) y luego 4/4. HTTP (`scratch/sso-http.mts`): 25/25 comprobaciones — sin `lv_admin` hasta confirmar; nonce repetido 409; firma mala, vencido, 126 s, marca desconocida 401; v/rol 400; confirmar desde otro origen o sin Origin 403; `t` equivocado 401; dos veces 409; la sesión del operador queda revocada (307 al login); el editor ve sus campañas y no los pedidos (401). La pantalla no se puede enmarcar (`X-Frame-Options: DENY`, `frame-ancestors 'none'`). |
| A15-03 | Bajo | ✅ Aceptado | `privateAddress` normaliza la IPv6 (8 grupos; valida con `net.isIPv6`; zona `%eth0`; IPv4 al final) y bloquea por prefijo numérico: fuera de 2000::/3, 2002::/16 (6to4), **2001::/23** (protocolos IETF: Teredo 2001:0000::/32, benchmarking, ORCHID…), 2001:db8::/32 y 3fff::/20 (documentación). | Prueba primero en rojo (Teredo expandido salía pública) y luego verde; 26 direcciones bloqueadas y 5 públicas. Bordes cotejados con `net.BlockList` de Node: 2001:1ff:ffff::1 bloqueada, 2001:200::1 pública, 3fff:0fff::1 bloqueada, 3fff:1000::1 pública. |

P1–P7 de `parcial.md` ya estaban resueltos o aceptados en `04acd23`.

## Pruebas
- `npm test` (base aislada): 135/135 (127 antes: −1 prueba de la firma vieja del SSO, +8 nuevas).
- `next build`: OK. Servidor reiniciado con `env -i` (L-18).

## Límites (no comprobado)
- Quien copia **a mano** su cookie y su permiso a otro navegador sigue pudiendo compartirlos (riesgo residual aceptado de D-60, igual que borrar el navegador para recibir una cuenta nueva).
- Navegadores distintos de Chrome: el paso «página → confirmación» depende de que la cookie del panel (`SameSite=Strict`) viaje en la navegación que inicia la propia página. Probado en Chrome (Browser Use).
- La representación IPv6 del DNS real del despliegue.

## Siguiente
A-016 cubre `04acd23 → HEAD` (estas correcciones, D-63, D-64, D-65 y D-66).
