-- Reversión de 20261011000008_size_extras.sql. Si hay pedidos ABIERTOS con recargo de talla se niega
-- (salvo set live247.allow_extras_down = 'on'). Los recargos se guardan en orders_extras_backup y se
-- restan del total para cumplir la regla anterior; el up los restaura.
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'orders' and column_name = 'extras_cop')
     and exists (select 1 from orders where extras_cop > 0 and status not in ('entregado','rechazado','cancelado'))
     and coalesce(current_setting('live247.allow_extras_down', true), '') <> 'on' then
    raise exception 'Hay pedidos abiertos con recargo de talla. Confirma con set live247.allow_extras_down = on' using errcode = 'P0001';
  end if;
end $$;
create table if not exists orders_extras_backup (id uuid primary key, extras_cop integer not null);
revoke all on orders_extras_backup from public;
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'orders' and column_name = 'extras_cop') then
    insert into orders_extras_backup select id, extras_cop from orders where extras_cop > 0
      on conflict (id) do update set extras_cop = excluded.extras_cop;
    alter table orders drop constraint if exists orders_pack_check;
    update orders set total_cop = total_cop - extras_cop where extras_cop > 0;
  end if;
end $$;
alter table orders drop constraint if exists orders_extras_check;
alter table orders drop column if exists extras_cop;
create or replace function orders_fill_total() returns trigger language plpgsql set search_path = public as $$
begin
  if new.total_cop is null then new.total_cop := new.price_cop * new.quantity - new.discount_cop + coalesce(new.upsell_cop, 0); end if;
  return new;
end $$;
revoke execute on function orders_fill_total() from public;
alter table orders drop constraint if exists orders_pack_check;
alter table orders add constraint orders_pack_check check (
  quantity between 1 and 20 and discount_cop >= 0 and discount_cop < price_cop * quantity and (discount_cop = 0 or quantity > 1)
  and total_cop > 0 and total_cop = price_cop * quantity - discount_cop + upsell_cop
  and jsonb_typeof(items) = 'array' and jsonb_array_length(items) in (0, quantity) and pg_column_size(items) < 4096 and order_items_ok(items)
);
