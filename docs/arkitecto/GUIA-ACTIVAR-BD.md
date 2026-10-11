# Para Andrés: activar la base de datos real (5 minutos)

Cuando lo apruebes. El proyecto de Supabase está vacío: no hay datos en riesgo. Si algo sale mal, `supabase/migrations/20261010000001_init.down.sql` lo deja como estaba.

1. Abre **supabase.com** → proyecto **live-24-7** → menú izquierdo **SQL Editor** → **New query**.
2. En la terminal, copia el esquema al portapapeles:
   ```bash
   xclip -selection clipboard < ~/proyectos/live-24-7/supabase/migrations/20261010000001_init.sql 2>/dev/null || cat ~/proyectos/live-24-7/supabase/migrations/20261010000001_init.sql
   ```
   (Si no tienes `xclip`, se imprime en pantalla: selecciónalo todo y cópialo.)
3. Pégalo en el editor de Supabase → **Run**. Debe decir *Success. No rows returned*.
4. Repite con `supabase/seed.sql` (campaña de demostración).
5. Crea la contraseña del panel:
   ```bash
   cd ~/proyectos/live-24-7 && bash scripts/crear-admin.sh
   ```
6. Arranca:
   ```bash
   cd ~/proyectos/live-24-7 && npm run build && bash scripts/iniciar.sh
   ```
7. Abre http://127.0.0.1:3247/v/demo-bebes, haz un pedido y míralo en http://127.0.0.1:3247/admin.
