-- Recargo por talla (D-45): p. ej. XXL +$5.000 por unidad. extras_cop = suma de los recargos de las unidades.
-- total = unidades × precio − descuento del pack + recargos de talla + upsell.
alter table orders add column if not exists extras_cop integer not null default 0;
alter table orders drop constraint if exists orders_extras_check;
alter table orders add constraint orders_extras_check check (extras_cop >= 0 and extras_cop <= 20000000);

-- Restaurar lo que guardó un down anterior.
do $$
begin
  if to_regclass('public.orders_extras_backup') is not null then
    alter table orders drop constraint if exists orders_pack_check;
    update orders o set extras_cop = b.extras_cop, total_cop = o.total_cop + b.extras_cop
      from orders_extras_backup b where b.id = o.id and o.extras_cop = 0;
    drop table orders_extras_backup;
  end if;
end $$;

alter table orders drop constraint if exists orders_pack_check;
alter table orders add constraint orders_pack_check check (
  quantity between 1 and 20
  and discount_cop >= 0
  and discount_cop < price_cop * quantity
  and (discount_cop = 0 or quantity > 1)
  and total_cop > 0
  and total_cop = price_cop * quantity - discount_cop + extras_cop + upsell_cop
  and jsonb_typeof(items) = 'array'
  and jsonb_array_length(items) in (0, quantity)
  and pg_column_size(items) < 4096
  and order_items_ok(items)
);

create or replace function orders_fill_total() returns trigger language plpgsql set search_path = public as $$
begin
  if new.total_cop is null then
    new.total_cop := new.price_cop * new.quantity - new.discount_cop + coalesce(new.extras_cop, 0) + coalesce(new.upsell_cop, 0);
  end if;
  return new;
end $$;
revoke execute on function orders_fill_total() from public;
