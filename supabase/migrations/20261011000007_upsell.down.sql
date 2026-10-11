-- Reversión de 20261011000007_upsell.sql. No pierde dinero: si hay pedidos ABIERTOS con upsell, se niega
-- (revertir los mostraría sin el producto adicional) salvo  set live247.allow_upsell_down = 'on';
-- Los upsells se copian a orders_upsell_backup y su valor se descuenta del total para cumplir la regla anterior.
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'orders' and column_name = 'upsell_cop')
     and exists (select 1 from orders where upsell_cop > 0 and status not in ('entregado','rechazado','cancelado'))
     and coalesce(current_setting('live247.allow_upsell_down', true), '') <> 'on' then
    raise exception 'Hay pedidos abiertos con upsell. Confirma con set live247.allow_upsell_down = on' using errcode = 'P0001';
  end if;
end $$;
create table if not exists orders_upsell_backup (id uuid primary key, upsell_name text, upsell_cop integer, capi_sent_at timestamptz);
revoke all on orders_upsell_backup from public;
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'orders' and column_name = 'upsell_cop') then
    insert into orders_upsell_backup select id, upsell_name, upsell_cop, capi_sent_at from orders where upsell_cop > 0 or capi_sent_at is not null
      on conflict (id) do update set upsell_name = excluded.upsell_name, upsell_cop = excluded.upsell_cop, capi_sent_at = excluded.capi_sent_at;
    alter table orders drop constraint if exists orders_pack_check;
    update orders set total_cop = total_cop - upsell_cop where upsell_cop > 0;
  end if;
end $$;
drop function if exists order_claim_conversion(uuid);
drop function if exists order_add_upsell(uuid, text, integer, integer);
alter table orders drop constraint if exists orders_upsell_check;
alter table orders drop column if exists capi_sent_at;
alter table orders drop column if exists upsell_cop;
alter table orders drop column if exists upsell_name;
create or replace function orders_fill_total() returns trigger language plpgsql set search_path = public as $$
begin
  if new.total_cop is null then new.total_cop := new.price_cop * new.quantity - new.discount_cop; end if;
  return new;
end $$;
revoke execute on function orders_fill_total() from public;
alter table orders drop constraint if exists orders_pack_check;
alter table orders add constraint orders_pack_check check (
  quantity between 1 and 20 and discount_cop >= 0 and discount_cop < price_cop * quantity and (discount_cop = 0 or quantity > 1)
  and total_cop > 0 and total_cop = price_cop * quantity - discount_cop
  and jsonb_typeof(items) = 'array' and jsonb_array_length(items) in (0, quantity) and pg_column_size(items) < 4096 and order_items_ok(items)
);
