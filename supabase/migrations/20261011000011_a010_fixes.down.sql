-- Reversión de 20261011000011_a010_fixes.sql: vuelve a las funciones de las migraciones 7 y 9.
-- No borra datos (solo dos columnas de control de la cola).
drop function if exists suppress_signed(text, integer, uuid, text, text);
drop function if exists outbox_claim(integer, integer, uuid);
create or replace function outbox_claim(p_limit integer, p_lease_seconds integer)
returns setof store_outbox language sql set search_path = public as $$
  update store_outbox o set locked_until = now() + make_interval(secs => p_lease_seconds)
   where o.order_id in (
     select order_id from store_outbox
      where done_at is null and next_at <= now() and (locked_until is null or locked_until < now())
      order by next_at limit least(greatest(p_limit, 1), 50)
      for update skip locked)
  returning o.*;
$$;
create or replace function order_add_upsell(p_order uuid, p_name text, p_cop integer, p_window_seconds integer)
returns integer language plpgsql set search_path = public as $$
declare v_total integer;
begin
  if p_cop <= 0 or p_window_seconds < 1 then raise exception 'parámetros inválidos' using errcode = '22023'; end if;
  update orders set upsell_name = p_name, upsell_cop = p_cop, total_cop = total_cop + p_cop
   where id = p_order and upsell_cop = 0 and status = 'capturado' and deleted_at is null
     and created_at > now() - make_interval(secs => p_window_seconds)
  returning total_cop into v_total;
  return v_total;
end $$;
create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_phone text; n_orders integer; n_leads integer := 0;
begin
  if p_order_code is null and p_phone is null then raise exception 'falta titular' using errcode = '22023'; end if;
  if p_phone is not null then v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10); end if;
  if v_phone is null then
    select right(telefono, 10) into v_phone from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
  end if;
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, suppressed_at = now(), updated_at = now()
   where brand_id = p_brand and suppressed_at is null
     and ((p_order_code is not null and code = p_order_code) or (v_phone is not null and right(telefono, 10) = v_phone));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n_leads = row_count;
  end if;
  return n_orders + n_leads;
end $$;
revoke execute on function outbox_claim(integer, integer), order_add_upsell(uuid, text, integer, integer), suppress_subject(uuid, text, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function outbox_claim(integer,integer), order_add_upsell(uuid,text,integer,integer), suppress_subject(uuid,text,text) to service_role;
  end if;
end $$;
alter table store_outbox drop column if exists retry_from;
alter table store_outbox drop column if exists locked_by;
