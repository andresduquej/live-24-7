-- Experiencia tipo live (D-33, D-34, D-35): configuración por campaña, comentarios de
-- espectadores simulados y contactos para "Avísame" (CRM / remarketing).

-- Configuración de la experiencia: la valida la aplicación (src/lib/experience.ts); aquí solo forma y tamaño.
alter table campaigns add column if not exists experience jsonb not null default '{}'::jsonb;
alter table campaigns drop constraint if exists campaigns_experience_shape;
alter table campaigns add constraint campaigns_experience_shape
  check (jsonb_typeof(experience) = 'object' and pg_column_size(experience) < 16384);

-- Comentarios programados: de la marca (con etiqueta) o de un espectador simulado (D-33).
alter table scheduled_comments add column if not exists kind text not null default 'brand';
alter table scheduled_comments drop constraint if exists scheduled_comments_kind;
alter table scheduled_comments add constraint scheduled_comments_kind check (kind in ('brand','viewer'));

-- Contactos de "Avísame del próximo live u ofertas" (D-35). Con autorización expresa (Ley 1581):
-- se guarda el texto exacto que aceptó la persona.
create table if not exists leads (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null unique,
  brand_id      uuid not null references brands(id) on delete cascade,
  campaign_id   uuid references campaigns(id) on delete set null,
  email         text check (email is null or (length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  whatsapp      text check (whatsapp is null or whatsapp ~ '^57[0-9]{10}$'),
  consent_text  text not null check (length(consent_text) between 10 and 600 and consent_text !~ '[[:cntrl:]]'
                                     and consent_text !~ '[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]'),  -- A-008 H-07
  created_at    timestamptz not null default now(),
  check (email is not null or whatsapp is not null)
);
create index if not exists leads_brand_created on leads (brand_id, created_at desc);
-- Un contacto por marca (A-008 H-06): repetir el mismo número o correo no crea filas nuevas.
create unique index if not exists leads_brand_whatsapp on leads (brand_id, whatsapp) where whatsapp is not null;
create unique index if not exists leads_brand_email on leads (brand_id, lower(email)) where email is not null;
alter table leads enable row level security;
revoke all on leads from public;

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

do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on leads from %I', r);
      execute format('revoke execute on function save_campaign(jsonb) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    -- Solo lo que usa la app (A-008 H-09): leer, crear y borrar (derecho de supresión, Ley 1581).
    revoke all on leads from service_role;
    grant select, insert, delete on leads to service_role;
    grant execute on function save_campaign(jsonb) to service_role;
  end if;
end $$;
