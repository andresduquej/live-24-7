-- A17-07: se niega si hay supresiones por reenviar (pendientes o fallidas): se perderían. Para forzarlo, después de un
-- respaldo: set live247.allow_suppressions_down = 'on';
do $$
declare active boolean;
begin
  if to_regclass('public.store_suppressions') is not null then
    execute 'select exists (select 1 from store_suppressions where state in (''pendiente'', ''fallido''))' into active;
    if active and coalesce(current_setting('live247.allow_suppressions_down', true), '') <> 'on' then
      raise exception 'Hay supresiones por reenviar a la tienda. Haz un respaldo y confirma con set live247.allow_suppressions_down = on' using errcode = 'P0001';
    end if;
  end if;
end $$;
-- Revierte 20261012000018_live_suppressions (la cola de reenvíos y sus funciones). Las supresiones ya hechas en Live
-- (pedidos anonimizados, contactos borrados) NO se deshacen: no hay datos para restaurarlas.
drop function if exists suppression_retry(uuid);
drop function if exists suppression_finish(uuid, uuid, text, integer, timestamptz, text, text, date);
drop function if exists suppression_claim(integer, integer, uuid);
drop function if exists suppress_direct(uuid, text, text);
drop table if exists store_suppressions;
