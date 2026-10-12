# Para Andrés: activar la base de datos real (5 minutos)

Cuando lo apruebes. Tu Supabase (proyecto **live-24-7**, `oahyvniyugkdqupuqdih`) está **vacío**: el 12 oct tenía 0 tablas. No hay datos en riesgo.
Todo va en **una sola transacción**: si algo falla, no queda nada a medias. Si después quieres deshacerlo, `supabase/esquema-quitar.sql` borra solo lo de Live.
Probado antes en el mismo Postgres de Supabase (17.6): subir, quitar y subir otra vez (D-76).

1. Abre el archivo en GitHub: <https://github.com/andresduquej/live-24-7/blob/main/supabase/esquema-completo.sql> y toca el botón **Copy raw file** (arriba a la derecha del archivo).
2. Abre **supabase.com** → proyecto **live-24-7** → menú izquierdo **SQL Editor** → **New query**.
3. Pega (Cmd+V) y dale **Run**.
   - Si sale un aviso de operación destructiva, es normal: son limpiezas internas de las migraciones sobre una base vacía. Confírmalo.
   - Debe decir *Success. No rows returned*.
4. Escríbele «listo» al Arkitecto. Él comprueba, solo leyendo, que estén las 15 tablas.

Después sigue Hostinger (P-53): el Arkitecto te guía clic por clic.
