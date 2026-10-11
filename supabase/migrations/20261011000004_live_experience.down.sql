-- Reversión de 20261011000004_live_experience.sql.
-- ⚠️ Borra los contactos (leads). Antes de revertir con datos reales: exportar el CSV desde /admin/contactos.
-- Los comentarios de espectador pasan a ser de la marca (no se borran).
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
                           start_seconds, show_form, show_whatsapp, status, video_delete_after)
    values (v_brand, v_product, p->>'slug', p->>'internal_name', nullif(p->>'mux_playback_id', ''),
            nullif(p->>'video_src', ''), nullif(p->>'youtube_id', ''), nullif(p->>'poster_url', ''), coalesce((p->>'start_seconds')::int, 0),
            coalesce((p->>'show_form')::boolean, true), coalesce((p->>'show_whatsapp')::boolean, true),
            coalesce(p->>'status', 'draft'), (current_date + interval '6 months')::date)  -- D-18
    returning id into v_id;
  else
    update campaigns set brand_id = v_brand, product_id = v_product, slug = p->>'slug',
           internal_name = p->>'internal_name', mux_playback_id = nullif(p->>'mux_playback_id', ''),
           video_src = nullif(p->>'video_src', ''), youtube_id = nullif(p->>'youtube_id', ''), poster_url = nullif(p->>'poster_url', ''),
           start_seconds = coalesce((p->>'start_seconds')::int, 0),
           show_form = coalesce((p->>'show_form')::boolean, true),
           show_whatsapp = coalesce((p->>'show_whatsapp')::boolean, true),
           status = coalesce(p->>'status', 'draft')
     where id = v_id;
    if not found then raise exception 'campaña inexistente' using errcode = 'P0002'; end if;
  end if;

  -- Comentarios programados: se reemplazan completos
  delete from scheduled_comments where campaign_id = v_id;
  for c in select * from jsonb_array_elements(coalesce(p->'comments', '[]'::jsonb)) loop
    insert into scheduled_comments (campaign_id, at_second, display_name, body)
    values (v_id, (c->>'at_second')::int, c->>'display_name', c->>'body');
  end loop;

  return v_id;
end $$;
drop table if exists leads;
alter table scheduled_comments drop constraint if exists scheduled_comments_kind;
alter table scheduled_comments drop column if exists kind;
alter table campaigns drop constraint if exists campaigns_experience_shape;
alter table campaigns drop column if exists experience;
