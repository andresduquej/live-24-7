-- Variantes y paquetes (pack con talla y color por unidad, subtotal, descuento y total).
-- El precio lo calcula el servidor (src/lib/pricing.ts); la base guarda lo cobrado y valida su coherencia.

alter table products add column if not exists options jsonb not null default '{}'::jsonb;
alter table products drop constraint if exists products_options_shape;
alter table products add constraint products_options_shape
  check (jsonb_typeof(options) = 'object' and pg_column_size(options) < 8192);

alter table orders add column if not exists quantity integer not null default 1;
alter table orders add column if not exists items jsonb not null default '[]'::jsonb;
alter table orders add column if not exists discount_cop integer not null default 0;
alter table orders add column if not exists total_cop integer;
update orders set total_cop = price_cop * quantity - discount_cop where total_cop is null;
alter table orders alter column total_cop set not null;
-- Si no llega el total (inserciones antiguas o manuales), se calcula: unidades × precio − descuento.
create or replace function orders_fill_total() returns trigger language plpgsql set search_path = public as $$
begin
  if new.total_cop is null then new.total_cop := new.price_cop * new.quantity - new.discount_cop; end if;
  return new;
end $$;
revoke execute on function orders_fill_total() from public;
drop trigger if exists orders_fill_total on orders;
create trigger orders_fill_total before insert on orders for each row execute function orders_fill_total();
-- Cada variante: objeto {size, color} de textos cortos, sin caracteres de control (A-009).
create or replace function order_items_ok(p jsonb) returns boolean language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'array' and not exists (
    select 1 from jsonb_array_elements(p) e
     where jsonb_typeof(e) <> 'object'
        or (select count(*) from jsonb_object_keys(e) k where k not in ('size','color')) > 0
        or jsonb_typeof(e->'size') is distinct from 'string' or jsonb_typeof(e->'color') is distinct from 'string'
        or length(e->>'size') > 20 or length(e->>'color') > 24
        or (e->>'size') ~ '[[:cntrl:]]' or (e->>'color') ~ '[[:cntrl:]]'
  );
$$;
revoke execute on function order_items_ok(jsonb) from public;
alter table orders drop constraint if exists orders_pack_check;
-- Restaurar lo que guardó un down anterior (A-009 R2-01).
do $$
begin
  if to_regclass('public.orders_packs_backup') is not null then
    alter table orders drop constraint if exists orders_pack_check;
    update orders o set quantity = b.quantity, items = b.items, discount_cop = b.discount_cop, total_cop = b.total_cop
      from orders_packs_backup b where b.id = o.id;
    drop table orders_packs_backup;
  end if;
  if to_regclass('public.products_options_backup') is not null then
    update products p set options = b.options from products_options_backup b where b.id = p.id;
    drop table products_options_backup;
  end if;
end $$;
-- price_cop = precio unitario; total = unidades × precio − descuento.
alter table orders add constraint orders_pack_check check (
  quantity between 1 and 20
  and discount_cop >= 0
  and discount_cop < price_cop * quantity        -- nunca gratis ni con descuento mayor que el subtotal
  and (discount_cop = 0 or quantity > 1)          -- solo los paquetes llevan descuento
  and total_cop > 0
  and total_cop = price_cop * quantity - discount_cop
  and jsonb_typeof(items) = 'array'
  and jsonb_array_length(items) in (0, quantity)
  and pg_column_size(items) < 4096
  and order_items_ok(items)
);

create or replace function save_campaign(p jsonb) returns uuid
language plpgsql set search_path = public as $$
declare
  v_brand   uuid := nullif(p->'brand'->>'id', '')::uuid;
  v_product uuid := nullif(p->'product'->>'id', '')::uuid;
  v_id      uuid := nullif(p->>'id', '')::uuid;
  c         jsonb;
  v_current uuid;
begin
  -- Al editar, la marca debe ser la que ya tiene la campaña (A-003 A3-08).
  if v_id is not null then
    select brand_id into v_current from campaigns where id = v_id;
    if not found then raise exception 'campaña inexistente' using errcode = 'P0002'; end if;
    if v_brand is distinct from v_current then raise exception 'no se puede cambiar la marca de una campaña' using errcode = '22023'; end if;
  end if;

  -- Marca
  if v_brand is null then
    insert into brands (name, whatsapp)
    values (p->'brand'->>'name', nullif(p->'brand'->>'whatsapp', ''))
    returning id into v_brand;
  else
    update brands set name = p->'brand'->>'name', whatsapp = nullif(p->'brand'->>'whatsapp', '')
     where id = v_brand;
    if not found then raise exception 'marca inexistente' using errcode = 'P0002'; end if;
  end if;

  -- Producto (siempre de esa marca)
  if v_product is null then
    insert into products (brand_id, name, description, price_cop, active, options)
    values (v_brand, p->'product'->>'name', coalesce(p->'product'->>'description', ''),
            (p->'product'->>'price_cop')::int, coalesce((p->'product'->>'active')::boolean, true),
            coalesce(p->'product'->'options', '{}'::jsonb))
    returning id into v_product;
  else
    update products set name = p->'product'->>'name', description = coalesce(p->'product'->>'description', ''),
           price_cop = (p->'product'->>'price_cop')::int, active = coalesce((p->'product'->>'active')::boolean, true),
           options = coalesce(p->'product'->'options', '{}'::jsonb)
     where id = v_product and brand_id = v_brand;
    if not found then raise exception 'producto inexistente o de otra marca' using errcode = 'P0002'; end if;
  end if;

  -- Campaña
  if v_id is null then
    insert into campaigns (brand_id, product_id, slug, internal_name, mux_playback_id, video_src, youtube_id, poster_url,
                           start_seconds, show_form, show_whatsapp, status, video_delete_after, experience)
    values (v_brand, v_product, p->>'slug', p->>'internal_name', nullif(p->>'mux_playback_id', ''),
            nullif(p->>'video_src', ''), nullif(p->>'youtube_id', ''), nullif(p->>'poster_url', ''), coalesce((p->>'start_seconds')::int, 0),
            coalesce((p->>'show_form')::boolean, true), coalesce((p->>'show_whatsapp')::boolean, true),
            coalesce(p->>'status', 'draft'), (current_date + interval '6 months')::date,  -- D-18
            coalesce(p->'experience', '{}'::jsonb))
    returning id into v_id;
  else
    update campaigns set brand_id = v_brand, product_id = v_product, slug = p->>'slug',
           internal_name = p->>'internal_name', mux_playback_id = nullif(p->>'mux_playback_id', ''),
           video_src = nullif(p->>'video_src', ''), youtube_id = nullif(p->>'youtube_id', ''), poster_url = nullif(p->>'poster_url', ''),
           start_seconds = coalesce((p->>'start_seconds')::int, 0),
           show_form = coalesce((p->>'show_form')::boolean, true),
           show_whatsapp = coalesce((p->>'show_whatsapp')::boolean, true),
           status = coalesce(p->>'status', 'draft'),
           experience = coalesce(p->'experience', '{}'::jsonb)
     where id = v_id;
    if not found then raise exception 'campaña inexistente' using errcode = 'P0002'; end if;
  end if;

  -- Comentarios programados: se reemplazan completos
  delete from scheduled_comments where campaign_id = v_id;
  for c in select * from jsonb_array_elements(coalesce(p->'comments', '[]'::jsonb)) loop
    insert into scheduled_comments (campaign_id, at_second, display_name, body, kind)
    values (v_id, (c->>'at_second')::int, c->>'display_name', c->>'body', coalesce(c->>'kind', 'brand'));
  end loop;

  return v_id;
end $$;

do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function save_campaign(jsonb) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function save_campaign(jsonb) to service_role;
  end if;
end $$;
