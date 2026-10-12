Resultado de la auditoría estática:

- **A15-01:** corregido. El permiso incluye el hash de `lv_o` y `/api/solicitudes` exige la misma cookie.
- **A15-02:** corregido en el flujo normal, pero queda un fallo de revocación descrito en **A16-01**.
- **A15-03:** corregido estáticamente. La IPv6 se normaliza y se bloquean Teredo, 6to4, documentación y rangos reservados.

### A16-01 — Medio — La revocación de la sesión anterior falla en modo “fail-open”

**Evidencia:** `src/app/api/integracion/sso/confirmar/route.ts:73`

```ts
revokeSession(prev, cfg.secret, cfg.generation);
await store.revokeSessionHash(...).catch((err) =>
  console.error("[sso] no se pudo guardar la revocación...", err.message)
);
```

Después de ignorar el error, la ruta continúa y emite la nueva sesión en `:81-87`.

**Escenario:** si Supabase está caído o falla la escritura, la sesión anterior queda revocada solo en memoria de esa instancia. En otra instancia, o con una copia del cookie anterior, el token del operador/editor sigue siendo válido.

**Corrección propuesta:** fallar cerrado: no emitir la nueva sesión si la revocación persistente no confirma éxito. Idealmente, realizar revocación y emisión mediante una operación transaccional o una “familia de sesiones” con generación persistida.

### A16-02 — Medio, a verificar — Las zonas de la tienda quedan permitidas cuando la consulta falla

**Evidencia:** `src/server/storePolicy.ts:14-19`

```ts
const z = cfg ? await getZones(cfg) : null;
return z?.excluded.length
  ? normalizeCoverage({ excluded: [...own.excluded, ...z.excluded] })
  : own;
```

`getZones` devuelve la caché anterior o `null` ante error en `src/server/tienda.ts:198-215`.

**Escenario:** en una marca integrada, si nunca hubo caché válida, o si la caché caducó y la tienda no responde, el formulario y el servidor usan solo las zonas de la campaña. Un comprador puede completar un pedido en una zona que la tienda no cubre. Si la tienda luego responde `422 zona_sin_envio`, el comprador ya recibió una confirmación falsa. Además, una caché antigua puede utilizarse indefinidamente durante una caída prolongada.

**Corrección propuesta:** distinguir “sin integración”, “snapshot válido” y “consulta fallida”. Para una marca integrada sin snapshot fresco, devolver `503` y no aceptar pedidos. Si se conserva una caché stale, imponer una edad máxima explícita y mostrar su antigüedad.

La severidad depende de si la tienda siempre rechaza posteriormente esas zonas; el contrato no define claramente el comportamiento ante caída, por eso queda **a verificar**.

### A16-03 — Medio — `reset` borra silenciosamente la base persistente

**Evidencia:** `scripts/db-local.sh:91-101`

```bash
wipe() { down; docker volume rm "$N-data" ...; }
...
reset) wipe; up; check ;;
```

**Escenario:** quien use `reset` esperando reiniciar contenedores elimina el volumen `live247-data`, incluyendo campañas y pedidos locales. El borrado es irreversible y no requiere confirmación. La línea de uso inicial tampoco documenta `wipe`.

**Corrección propuesta:** hacer que `reset` conserve el volumen. Dejar el borrado únicamente en `wipe --yes` o exigir confirmación explícita y recomendar backup.

### A16-04 — Info, a verificar — El editor no muestra las zonas excluidas por la tienda

**Evidencia:** `src/components/CampaignEditor.tsx:657-665`

El editor solo renderiza `x.form.coverage`. Las zonas de la tienda se fusionan en las páginas públicas mediante `withStorePolicy`, pero no aparecen como lectura solamente en el editor.

**Escenario:** el editor puede configurar una campaña creyendo que una zona está disponible, aunque el formulario final la oculte.

**Corrección propuesta:** cargar y mostrar las zonas de la tienda como bloque de solo lectura, con versión/fecha de la última consulta.

### Comprobaciones sin hallazgo confirmado

- **D-65 SSO:** la firma usa `v1|live|marca|sub|editor|exp|nonce`, los secretos son por marca, `exp` está limitado a 125 segundos y el nonce se registra con uso único.
- **D-66:** existe sesión pendiente firmada, confirmación explícita, validación de `Origin`, `jti` de un solo uso y escape HTML. `next.config.ts:27-41` configura `frame-ancestors 'none'` y `X-Frame-Options: DENY`.
- **GET firmados:** `getSigned` incluye `pathname + search`, por lo que `/lives` y `/dominio`, o consultas distintas, no comparten firmas. No incluye método por decisión D-65. La repetición durante la ventana de ±5 minutos es posible, pero las rutas son de solo lectura, agregadas y limitadas por tasa.
- **Resumen de lives:** las funciones SQL filtran por `p_brand`; `pedidos` y `creado` no contienen datos de compradores ni de otra marca.
- **Catálogo:** la respuesta se valida, los textos se renderizan mediante React, las imágenes se restringen a `https://` y la normalización posterior vuelve a validar las URL. No encontré XSS confirmado.
- **Catálogo entre marcas:** `/api/admin/catalogo` compara el `brandId` de la sesión editorial con la marca solicitada; no encontré lectura cruzada.
- **IPv6:** `ipv6Groups` normaliza formas comprimidas, expandidas, IPv4 embebida y zonas; `privateAddress` bloquea los rangos relevantes de A15-03.

| ID | Severidad | Estado |
|---|---|---|
| A16-01 | Medio | Confirmado |
| A16-02 | Medio | A verificar según contrato de caída |
| A16-03 | Medio | Confirmado |
| A16-04 | Info | A verificar según requisito de UI |

No ejecuté pruebas, servidores, DNS ni red. Tampoco pude comprobar el comportamiento real de Supabase ante fallos concurrentes, los headers desplegados en producción, la implementación real de la tienda, la caché entre múltiples instancias ni la prueba conjunta en staging.