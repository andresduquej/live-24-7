# A-008 · Evaluación (sobre 22a1f4c)
Resultado: 0 críticos, 0 altos, 3 medios, 5 bajos y 3 informativos. Medios y bajos aceptados y corregidos.

| Hallazgo | Decisión | Corrección | Verificación |
|---|---|---|---|
| H-01 · Límite de /api/avisos después de consultar la base | Aceptado | `allowSubmit` va primero | 12 peticiones a un slug falso → 10×404 y 2×429 |
| H-03 · localStorage bloqueado rompe /v/ | Aceptado | Lectura dentro de `try`, más `src/app/v/[slug]/error.tsx` | En Chrome con localStorage que lanza error: la página carga y el visitante entra con número nuevo |
| H-04 · `frame-src https:` en todo el sitio; iframe sin sandbox | Aceptado | CSP por ruta (solo `/v/` permite `https:`); `sandbox` sin `allow-top-navigation` | `/v/` con `https:`; `/admin/login` solo YouTube |
| H-02 · Longitud en UTF-16 frente a puntos de código | Aceptado | Se normaliza y valida por puntos de código, con aviso en el editor | Prueba: 🙂×5 → texto por defecto y error en el editor |
| H-05 · Enter en el paso 1 envía el formulario | Aceptado | Enter en el paso 1 avanza | Navegador: pasa al paso 2 sin errores ocultos |
| H-06 · Contactos duplicados o inscritos por terceros | Parcial | Índices únicos (marca+WhatsApp, marca+correo); un 409 cuenta como "ya inscrito" | Prueba: el mismo correo con otra mayúscula no duplica. **Pendiente P-30:** confirmar el contacto (doble opt-in) antes del remarketing |
| H-07 · Caracteres de dirección (U+202E…) | Aceptado | Se eliminan en JS y la base los rechaza con CHECK | Prueba de normalización e integración |
| H-08 · URL larga cortada sin aviso | Aceptado | Se rechaza con "Enlace demasiado largo" | Prueba |
| H-09 · service_role con todos los permisos sobre leads | Aceptado | `revoke all` y luego `grant select, insert, delete` | information_schema: DELETE, INSERT, SELECT |
| H-10 · Sin plazo de conservación ni borrado de contactos | Pendiente | Ya en P-29 | Bloquea la captación real |
| H-11 · El down borra leads | Aceptado | Advertido en el encabezado | — |
