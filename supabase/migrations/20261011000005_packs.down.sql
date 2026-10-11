-- Reversión de 20261011000005_packs.sql.
-- ⚠️ Pierde el detalle de paquetes y variantes de los pedidos (quedan unidad, precio y datos de entrega).
-- Antes de revertir con datos reales: exportar el CSV de pedidos.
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
    insert into products (brand_id, name, description, price_cop, active)
    values (v_brand, p->'product'->>'name', coalesce(p->'product'->>'description', ''),
            (p->'product'->>'price_cop')::int, coalesce((p->'product'->>'active')::boolean, true))
    returning id into v_product;
  else
    update products set name = p->'product'->>'name', description = coalesce(p->'product'->>'description', ''),
           price_cop = (p->'product'->>'price_cop')::int, active = coalesce((p->'product'->>'active')::boolean, true)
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
drop trigger if exists orders_fill_total on orders;
drop function if exists orders_fill_total();
alter table orders drop constraint if exists orders_pack_check;
drop function if exists order_items_ok(jsonb);
alter table orders drop column if exists total_cop;
alter table orders drop column if exists discount_cop;
alter table orders drop column if exists items;
alter table orders drop column if exists quantity;
alter table products drop constraint if exists products_options_shape;
alter table products drop column if exists options;
