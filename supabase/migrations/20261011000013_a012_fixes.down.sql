-- Reversión de 20261011000013_a012_fixes.sql: vuelve order_add_upsell a la versión de la migración 11.
-- Las columnas nuevas solo guardan la ventana y la decisión del upsell (no hay datos que respaldar).
drop function if exists order_upsell_decline(uuid);

create or replace function order_add_upsell(p_order uuid, p_name text, p_cop integer, p_window_seconds integer)
returns integer language plpgsql set search_path = public as $$
declare v_total integer;
begin
  if p_cop <= 0 or p_window_seconds < 1 then raise exception 'parámetros inválidos' using errcode = '22023'; end if;
  update orders set upsell_name = p_name, upsell_cop = p_cop, total_cop = total_cop + p_cop
   where id = p_order and upsell_cop = 0 and status = 'capturado' and deleted_at is null and suppressed_at is null
     and created_at > now() - make_interval(secs => p_window_seconds)
     and not exists (select 1 from store_outbox s where s.order_id = p_order
                      and (s.body is not null or s.done_at is not null or (s.locked_until is not null and s.locked_until > now())))
  returning total_cop into v_total;
  return v_total;
end $$;

alter table orders drop column if exists upsell_decided_at;
alter table orders drop column if exists upsell_until;
