## Hallazgos

### A15-01 — Alto — Permiso de precio reutilizable entre visitantes

**Evidencia:** `src/server/flashToken.ts:13-15`

```ts
const payload = Buffer.from(`${campaignId}.${endsAt}`).toString("base64url");
return `${payload}.${HMAC}`;
```

El token solo contiene `campaignId` y `endsAt`; no contiene ni está ligado a un visitante, cookie o sesión. El endpoint lo entrega a cualquier solicitante (`src/app/api/oferta/route.ts:17-23`) y el pedido acepta cualquier token válido de la campaña (`src/app/api/solicitudes/route.ts:53-56`).

**Escenario:** un visitante obtiene un token vigente y lo comparte con otros usuarios. Todos pueden comprar al precio del live hasta que expire, sin necesitar su cookie ni su IP.

**Corrección:** emitir una cookie HttpOnly, aleatoria y SameSite para el visitante; incluir su hash en el permiso firmado y exigir ambos elementos al crear el pedido. Alternativamente, registrar el permiso server-side y limitarlo a una sesión/visitante.

---

### A15-02 — Bajo — Login CSRF en el SSO de la tienda

**Evidencia:** `src/app/api/integracion/sso/route.ts:431-439`

```ts
const cookie = `${SESSION_COOKIE}=${token}; ... SameSite=Strict ...`;
return page(200, "Entrando al editor de Live…", { cookie, refresh: dest });
```

El endpoint acepta deliberadamente un POST cross-site y establece directamente la cookie de sesión `lv_admin`; la respuesta navega automáticamente al panel.

**Escenario:** un atacante con una marca propia genera un formulario SSO válido y lo autoenvía desde su sitio. El navegador de la víctima queda cambiado silenciosamente a una sesión de editor de la marca del atacante. Si la víctima tenía una sesión del operador abierta, esta cookie la reemplaza y puede ejecutar acciones creyendo estar en otro contexto.

No permite acceder a la marca de la víctima, pero sí permite fijar silenciosamente el contexto de sesión y provocar acciones no intencionadas.

**Corrección:** usar una sesión SSO pendiente y mostrar una pantalla de confirmación en el dominio principal con la marca y el destino; solo después de una interacción explícita emitir `lv_admin`. No sobrescribir directamente una sesión existente sin confirmación.

---

### A15-03 — Bajo, a verificar — Detección incompleta de direcciones Teredo

**Evidencia:** `src/server/domains.ts:89-95`

```ts
return a.startsWith("2002:") ||
       a.startsWith("2001:db8:") ||
       a.startsWith("2001:0db8:") ||
       /^2001:0?:/.test(a);
```

La expresión solo reconoce Teredo en formas como `2001:0:` o `2001::`; no cubre explícitamente la representación expandida `2001:0000:...`, que pertenece a `2001:0000::/32`.

**Escenario:** si el resolvedor devuelve una dirección IPv6 expandida Teredo para un dominio controlado por un atacante, `safeLookup` podría considerarla pública y `ecoRequest` intentaría conectarse a ella.

**Corrección:** parsear IPv6 con una rutina de normalización fiable y bloquear por prefijo numérico `2001:0000::/32`, además de las redes reservadas ya contempladas.

Marcado “a verificar” porque no se pudo comprobar qué representación devuelve el resolvedor DNS real del despliegue.

## Resumen

| ID | Severidad | Área |
|---|---|---|
| A15-01 | Alto | D-60, permiso de precio |
| A15-02 | Bajo | D-62, login CSRF |
| A15-03 | Bajo, a verificar | D-61, SSRF/DNS |

No encontré evidencia confirmada de que un editor pueda leer o modificar pedidos, chat, contactos, métricas, CSV, estados, reintentos, campañas o productos de otra marca. Las rutas administrativas no relacionadas con campañas permanecen detrás de `isAdmin`, y el POST de campañas vuelve a fijar la marca del editor.

No repetí P1–P7.

## No comprobado

No ejecuté la aplicación, pruebas, migraciones, DNS, TLS ni red. Tampoco pude verificar:

- La implementación del formulario SSO en la tienda y la custodia real de `LIVE_SSO_SECRETO`.
- La configuración real del proxy para `Host`, `X-Real-IP` y `X-Forwarded-For`.
- El comportamiento del navegador con `SameSite=Strict` en el flujo completo.
- La representación IPv6 que entrega el DNS real.
- Carreras distribuidas de nonce, revocación y sesiones contra Supabase real.