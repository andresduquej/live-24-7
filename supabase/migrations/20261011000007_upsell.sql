-- Upsell de 1 clic después del pedido (D-44): se suma al MISMO pedido (sin pedir datos otra vez).
-- total = unidades × precio − descuento + upsell. Además, capi_sent_at garantiza que la conversión
-- por servidor (Meta/TikTok/GA4) se envíe una sola vez, con el total final.
alter table orders add column if not exists upsell_name text;
alter table orders add column if not exists upsell_cop integer not null default 0;
alter table orders add column if not exists capi_sent_at timestamptz;

-- Restaurar lo que guardó un down anterior.
do $$
begin
  if to_regclass('public.orders_upsell_backup') is not null then
    alter table orders drop constraint if exists orders_pack_check;
    update orders o set upsell_name = b.upsell_name, upsell_cop = coalesce(b.upsell_cop, 0),
           total_cop = o.total_cop + coalesce(b.upsell_cop, 0), capi_sent_at = b.capi_sent_at
      from orders_upsell_backup b where b.id = o.id and o.upsell_cop = 0;
    drop table orders_upsell_backup;
  end if;
end $$;

alter table orders drop constraint if exists orders_upsell_check;
alter table orders add constraint orders_upsell_check check (
  upsell_cop >= 0 and upsell_cop <= 50000000
  and (upsell_cop = 0) = (upsell_name is null)
  and (upsell_name is null or (length(upsell_name) between 2 and 120 and upsell_name !~ '[[:cntrl:]]'))
);

-- La regla del total incluye el upsell.
alter table orders drop constraint if exists orders_pack_check;
alter table orders add constraint orders_pack_check check (
  quantity between 1 and 20
  and discount_cop >= 0
  and discount_cop < price_cop * quantity
  and (discount_cop = 0 or quantity > 1)
  and total_cop > 0
  and total_cop = price_cop * quantity - discount_cop + upsell_cop
  and jsonb_typeof(items) = 'array'
  and jsonb_array_length(items) in (0, quantity)
  and pg_column_size(items) < 4096
  and order_items_ok(items)
);

-- Total por defecto también con upsell (inserciones manuales).
create or replace function orders_fill_total() returns trigger language plpgsql set search_path = public as $$
begin
  if new.total_cop is null then new.total_cop := new.price_cop * new.quantity - new.discount_cop + coalesce(new.upsell_cop, 0); end if;
  return new;
end $$;
revoke execute on function orders_fill_total() from public;

-- Aceptar el upsell: atómico y UNA sola vez, solo pedidos recientes y aún en «capturado».
create or replace function order_add_upsell(p_order uuid, p_name text, p_cop integer, p_window_seconds integer)
returns integer language plpgsql set search_path = public as $$
declare v_total integer;
begin
  if p_cop <= 0 or p_window_seconds < 1 then raise exception 'parámetros inválidos' using errcode = '22023'; end if;
  update orders set upsell_name = p_name, upsell_cop = p_cop, total_cop = total_cop + p_cop
   where id = p_order and upsell_cop = 0 and status = 'capturado' and deleted_at is null
     and created_at > now() - make_interval(secs => p_window_seconds)
  returning total_cop into v_total;
  return v_total; -- null = no aplica (ya tenía upsell, venció o no existe)
end $$;

-- Reclamar el envío de la conversión: devuelve el total final solo la primera vez.
create or replace function order_claim_conversion(p_order uuid)
returns integer language sql set search_path = public as $$
  update orders set capi_sent_at = now() where id = p_order and capi_sent_at is null returning total_cop;
$$;

revoke execute on function order_add_upsell(uuid, text, integer, integer), order_claim_conversion(uuid) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function order_add_upsell(uuid,text,integer,integer), order_claim_conversion(uuid) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function order_add_upsell(uuid,text,integer,integer), order_claim_conversion(uuid) to service_role;
  end if;
end $$;
