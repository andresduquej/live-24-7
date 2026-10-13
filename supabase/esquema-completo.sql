-- Live 24-7 · esquema completo para una base NUEVA (Supabase real, P-15).
-- Generado por scripts/esquema-real.sh desde supabase/migrations (20261010000001_init.sql … 20261012000025_a022.sql, 26 migraciones), versión 17a5b0c. NO editar a mano.
-- Cómo: Supabase → SQL Editor → New query → pegar todo → Run.
-- Todo va en UNA transacción: si algo falla, no queda nada a medias.
begin;

-- ===== 20261010000001_init.sql =====
-- Live 24-7 · Esquema inicial del piloto (propuesta, NO aplicada)
-- Principio: RLS activado en todas las tablas y SIN políticas públicas.
-- El navegador no lee ni escribe directo; todo pasa por el servidor con la secret key.
-- Aplicar: Supabase → SQL Editor → pegar este archivo → Run. Revertir: 20261010000001_init.down.sql

create extension if not exists pgcrypto;

create table brands (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 2 and 80),
  whatsapp    text check (whatsapp ~ '^57[0-9]{10}$'),
  created_at  timestamptz not null default now()
);

create table products (
  id          uuid primary key default gen_random_uuid(),
  brand_id    uuid not null references brands(id) on delete restrict,
  name        text not null check (length(name) between 2 and 120),
  description text not null default '',
  price_cop   integer not null check (price_cop > 0),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table campaigns (
  id                 uuid primary key default gen_random_uuid(),
  brand_id           uuid not null references brands(id) on delete restrict,
  product_id         uuid not null references products(id) on delete restrict,
  slug               text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  internal_name      text not null,
  mux_playback_id    text check (mux_playback_id ~ '^[A-Za-z0-9]{10,80}$'),
  video_src          text check (video_src ~ '^https://'),  -- alternativa: URL HLS directa (pruebas)
  youtube_id         text check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),  -- alternativa: video de YouTube (D-32)
  poster_url         text check (poster_url ~ '^https://'),
  start_seconds      integer not null default 0 check (start_seconds between 0 and 86400),
  show_form          boolean not null default true,
  show_whatsapp      boolean not null default true,
  status             text not null default 'draft' check (status in ('draft','published','paused')),
  video_delete_after date,                        -- D-18: conservar 6 meses
  created_at         timestamptz not null default now(),
  check (num_nonnulls(mux_playback_id, video_src, youtube_id) = 1)  -- una sola fuente (A-007 A7-03)
);

create table scheduled_comments (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references campaigns(id) on delete cascade,
  at_second    integer not null check (at_second between 0 and 86400),
  display_name text not null check (length(display_name) between 1 and 40 and btrim(display_name) <> '' and display_name !~ '[[:cntrl:]]'),
  body         text not null check (length(body) between 1 and 200 and btrim(body) <> '' and body !~ '[[:cntrl:]]')
);
create index on scheduled_comments (campaign_id, at_second);

-- Pedidos (D-17). Estados: capturado → confirmado → despachado → entregado | rechazado | cancelado.
create table orders (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null unique,              -- idempotencia: un reintento no duplica
  code          text not null unique,
  campaign_id   uuid not null references campaigns(id) on delete restrict,
  brand_id      uuid not null references brands(id) on delete restrict,
  product_name  text not null,
  price_cop     integer not null check (price_cop > 0),
  payment       text not null default 'contra_entrega' check (payment in ('contra_entrega')),
  nombres       text not null check (length(nombres) <= 120),
  telefono      text not null check (telefono ~ '^(\+?57)?3[0-9]{9}$'),
  departamento  text not null check (length(departamento) <= 60),
  municipio     text not null check (length(municipio) <= 80),
  direccion     text not null check (length(direccion) <= 160),
  complemento   text not null default '' check (length(complemento) <= 120),
  correo        text check (correo is null or (length(correo) <= 120 and correo ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$')),
  status        text not null default 'capturado'
                check (status in ('capturado','confirmado','despachado','entregado','rechazado','cancelado')),
  deleted_at    timestamptz,                       -- borrado lógico
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on orders (brand_id, created_at desc);
create index on orders (created_at desc, id desc);

-- Límite de envíos persistente. ip_hash = sha256(sal + ip); nunca la IP en claro.
create table submit_attempts (
  ip_hash     text not null,
  created_at  timestamptz not null default now()
);
create index on submit_attempts (ip_hash, created_at);

-- Medición (requisito "Medición mínima"). Solo eventos reales del visitante.
create table events (
  id           bigint generated always as identity primary key,
  campaign_id  uuid not null references campaigns(id) on delete cascade,
  session_id   uuid not null,
  type         text not null check (type in ('view','play','ended','replay','store_click','form_submit','wa_click')),
  at_second    integer check (at_second >= 0),
  created_at   timestamptz not null default now()
);
create index on events (campaign_id, created_at);

-- Historial de cambios de estado (A-001 H-09) y updated_at automático (H-21).
create table order_status_changes (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references orders(id) on delete cascade,
  from_status text not null,
  to_status   text not null,
  changed_at  timestamptz not null default now()
);
create index on order_status_changes (order_id, changed_at);

create function orders_touch() returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    insert into order_status_changes (order_id, from_status, to_status) values (old.id, old.status, new.status);
  end if;
  return new;
end $$;
create trigger orders_touch before update on orders for each row execute function orders_touch();

-- Límite de envíos ATÓMICO (A-001 H-03): un bloqueo por ip_hash serializa las peticiones concurrentes.
-- También purga los intentos vencidos de esa IP (H-05).
create function allow_submit(p_ip_hash text, p_max int, p_window_seconds int)
returns boolean language plpgsql set search_path = public as $$
declare n int;
begin
  if p_max < 1 or p_window_seconds < 1 then raise exception 'parámetros de límite inválidos'; end if;  -- A-003 A3-09
  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 0));
  delete from submit_attempts where ip_hash = p_ip_hash and created_at < now() - make_interval(secs => p_window_seconds);
  select count(*) into n from submit_attempts where ip_hash = p_ip_hash;
  if n >= p_max then return false; end if;
  insert into submit_attempts (ip_hash) values (p_ip_hash);
  return true;
end $$;

-- Conservación de datos (A-001 H-05 / A7). Ejecutar a diario (pg_cron en Supabase o tarea externa).
-- Plazos propuestos, pendientes de confirmación de Andrés: intentos 1 día, eventos 180 días,
-- datos personales de TODO pedido (abierto, cerrado o borrado) anonimizados a los 365 días (A-003 A3-04).
-- Los pedidos abiertos a esa edad se marcan cancelados.
create function purge_old_data() returns jsonb language plpgsql set search_path = public as $$
declare a int; e int; o int;
begin
  delete from submit_attempts where created_at < now() - interval '1 day';
  get diagnostics a = row_count;
  delete from events where created_at < now() - interval '180 days';
  get diagnostics e = row_count;
  update orders set nombres = 'anonimizado', telefono = '3000000000', direccion = 'anonimizada',
         complemento = '', correo = null,
         status = case when status in ('entregado','rechazado','cancelado') then status else 'cancelado' end
   where created_at < now() - interval '365 days' and nombres <> 'anonimizado';
  get diagnostics o = row_count;
  return jsonb_build_object('intentos', a, 'eventos', e, 'pedidos_anonimizados', o);
end $$;

alter table brands             enable row level security;
alter table products           enable row level security;
alter table campaigns          enable row level security;
alter table scheduled_comments enable row level security;
alter table orders             enable row level security;
alter table submit_attempts    enable row level security;
alter table events             enable row level security;
alter table order_status_changes enable row level security;

-- Defensa en profundidad (A-001 H-14): los roles públicos de Supabase no tienen permisos aquí.
-- Solo el servidor (secret key → service_role) accede. En Postgres local estos roles no existen.
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
      execute format('revoke execute on all functions in schema public from %I', r);
      execute format('alter default privileges in schema public revoke all on tables from %I', r);
      execute format('alter default privileges in schema public revoke execute on functions from %I', r);
      execute format('alter default privileges in schema public revoke all on sequences from %I', r);
    end if;
  end loop;
end $$;
revoke execute on all functions in schema public from public;
-- Funciones futuras: Postgres da EXECUTE a PUBLIC por defecto; se quita (A-002).
alter default privileges revoke execute on functions from public; -- global: el permiso por defecto de PUBLIC no es por esquema
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function allow_submit(text, int, int), purge_old_data() to service_role;
  end if;
end $$;

-- ===== 20261011000001_editor.sql =====
-- Editor de campañas: guardado atómico de marca + producto + campaña + comentarios en una transacción.
-- Revertir: drop function if exists save_campaign(jsonb);

create function save_campaign(p jsonb) returns uuid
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

revoke execute on function save_campaign(jsonb) from public;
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

-- ===== 20261011000002_metrics.sql =====
-- Métricas por campaña para el panel (REQUISITOS: medición mínima).
-- 'watch' = segundos realmente reproducidos desde el último envío (1–60), para calcular minutos vistos.
-- Idempotente (A-005 M-03): se puede ejecutar dos veces. Restricciones NOT VALID + VALIDATE para
-- no bloquear escrituras en events mientras se revisan las filas existentes.
alter table events drop constraint if exists events_type_check;
alter table events add constraint events_type_check
  check (type in ('view','play','ended','replay','store_click','form_submit','wa_click','watch')) not valid;
alter table events validate constraint events_type_check;
alter table events drop constraint if exists events_watch_seconds;
alter table events add constraint events_watch_seconds
  check (type <> 'watch' or at_second between 1 and 60) not valid;
alter table events validate constraint events_watch_seconds;

-- Índice por fecha que cubre la consulta (A-005 M-02): el panel filtra solo por periodo.
create index if not exists events_created_cover on events (created_at) include (campaign_id, session_id, type, at_second);

-- Sesiones únicas por paso del embudo; pedidos = tabla orders (fuente de verdad).
-- Minutos (A-005 M-01): solo sesiones con 'play' y, por sesión, nunca más que el tiempo real
-- transcurrido entre su primer y último evento + 60 s. Inflarlos exige esperar en tiempo real.
create or replace function campaign_metrics(p_since timestamptz)
returns table (
  campaign_id uuid, slug text, internal_name text, brand text, status text,
  visitas bigint, reproducciones bigint, minutos numeric, finalizaron bigint,
  clic_tienda bigint, formularios bigint, clic_whatsapp bigint, pedidos bigint
)
language sql stable set search_path = public as $$
  with s as (
    select e.campaign_id, e.session_id,
           bool_or(e.type = 'view')        as v,
           bool_or(e.type = 'play')        as p,
           bool_or(e.type = 'ended')       as f,
           bool_or(e.type = 'store_click') as t,
           bool_or(e.type = 'form_submit') as fo,
           bool_or(e.type = 'wa_click')    as w,
           least(coalesce(sum(e.at_second) filter (where e.type = 'watch'), 0),
                 extract(epoch from max(e.created_at) - min(e.created_at)) + 60) as seg
      from events e where e.created_at >= p_since
     group by e.campaign_id, e.session_id
  ), ev as (
    select campaign_id,
           count(*)                                                as visitas,  -- sesión con cualquier evento
           count(*) filter (where p)                               as reproducciones,
           round(coalesce(sum(seg) filter (where p), 0) / 60.0, 1) as minutos,
           count(*) filter (where f)                               as finalizaron,
           count(*) filter (where t)                               as clic_tienda,
           count(*) filter (where fo)                              as formularios,
           count(*) filter (where w)                               as clic_whatsapp
      from s where v group by campaign_id   -- solo sesiones que abrieron ESTA campaña (A-006 A6-04)
  ), od as (
    select o.campaign_id, count(*) as pedidos from orders o
     where o.created_at >= p_since and o.deleted_at is null group by o.campaign_id
  )
  select c.id, c.slug, c.internal_name, b.name, c.status,
         coalesce(ev.visitas, 0), coalesce(ev.reproducciones, 0), coalesce(ev.minutos, 0),
         coalesce(ev.finalizaron, 0), coalesce(ev.clic_tienda, 0), coalesce(ev.formularios, 0),
         coalesce(ev.clic_whatsapp, 0), coalesce(od.pedidos, 0)
    from campaigns c
    join brands b on b.id = c.brand_id
    left join ev on ev.campaign_id = c.id
    left join od on od.campaign_id = c.id
   order by coalesce(ev.visitas, 0) desc, c.created_at desc
$$;

revoke execute on function campaign_metrics(timestamptz) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function campaign_metrics(timestamptz) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function campaign_metrics(timestamptz) to service_role;
  end if;
end $$;

-- ===== 20261011000003_admin_security.sql =====
-- P-23: límite de intentos de login y revocación de sesiones del panel en la base de datos,
-- compartidos por todas las instancias (Vercel) y persistentes entre reinicios.
-- Las claves llegan ya resumidas (hash de IP, sha256 del token); aquí no hay datos personales.

create table if not exists admin_login_attempts (
  id          bigint generated always as identity primary key,
  key         text not null check (length(key) between 1 and 100),
  created_at  timestamptz not null default now()
);
create index if not exists admin_login_attempts_key on admin_login_attempts (key, created_at);

create table if not exists admin_revoked_sessions (
  token_hash  text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at  timestamptz not null
);

alter table admin_login_attempts   enable row level security;
alter table admin_revoked_sessions enable row level security;
revoke all on admin_login_attempts, admin_revoked_sessions from public;

-- Reserva un intento de forma atómica (bloqueo por clave). Devuelve el id reservado, o null si
-- la clave ya está en el tope. Se reserva ANTES de comprobar la contraseña (A-004).
create or replace function login_reserve(p_key text, p_max int, p_window_seconds int)
returns bigint language plpgsql set search_path = public as $$
declare n int; new_id bigint;
begin
  if p_max < 1 or p_window_seconds < 1 or p_key is null or length(p_key) not between 1 and 100 then
    raise exception 'parámetros de límite inválidos' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('login:' || p_key, 0));
  delete from admin_login_attempts where key = p_key and created_at < now() - make_interval(secs => p_window_seconds);
  select count(*) into n from admin_login_attempts where key = p_key;
  if n >= p_max then return null; end if;
  insert into admin_login_attempts (key) values (p_key) returning id into new_id;
  return new_id;
end $$;

-- Devuelve el intento reservado (contraseña correcta: no cuenta como fallo).
create or replace function login_release(p_id bigint)
returns void language sql set search_path = public as $$
  delete from admin_login_attempts where id = p_id;
$$;

create or replace function session_revoke(p_token_hash text, p_expires_at timestamptz)
returns void language plpgsql set search_path = public as $$
begin
  if p_expires_at > now() + interval '1 day' then raise exception 'caducidad inválida' using errcode = '22023'; end if;
  delete from admin_revoked_sessions where expires_at < now();
  insert into admin_revoked_sessions (token_hash, expires_at) values (p_token_hash, p_expires_at)
  on conflict (token_hash) do nothing;
end $$;

create or replace function session_is_revoked(p_token_hash text)
returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from admin_revoked_sessions where token_hash = p_token_hash and expires_at >= now());
$$;

-- Conservación (A-007 A7-02): la purga diaria también limpia intentos de login (>1 día) y sesiones revocadas vencidas.
create or replace function purge_old_data() returns jsonb language plpgsql set search_path = public as $$
declare a int; e int; o int; l int; s int;
begin
  delete from submit_attempts where created_at < now() - interval '1 day';
  get diagnostics a = row_count;
  delete from events where created_at < now() - interval '180 days';
  get diagnostics e = row_count;
  update orders set nombres = 'anonimizado', telefono = '3000000000', direccion = 'anonimizada',
         complemento = '', correo = null,
         status = case when status in ('entregado','rechazado','cancelado') then status else 'cancelado' end
   where created_at < now() - interval '365 days' and nombres <> 'anonimizado';
  get diagnostics o = row_count;
  delete from admin_login_attempts where created_at < now() - interval '1 day';
  get diagnostics l = row_count;
  delete from admin_revoked_sessions where expires_at < now();
  get diagnostics s = row_count;
  return jsonb_build_object('intentos', a, 'eventos', e, 'pedidos_anonimizados', o, 'intentos_login', l, 'sesiones_revocadas', s);
end $$;
create index if not exists admin_login_attempts_created on admin_login_attempts (created_at);

revoke execute on function login_reserve(text, int, int), login_release(bigint),
  session_revoke(text, timestamptz), session_is_revoked(text) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on admin_login_attempts, admin_revoked_sessions from %I', r);
      execute format('revoke all on sequence admin_login_attempts_id_seq from %I', r);
      execute format('revoke execute on function login_reserve(text,int,int), login_release(bigint), session_revoke(text,timestamptz), session_is_revoked(text) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function login_reserve(text,int,int), login_release(bigint),
      session_revoke(text,timestamptz), session_is_revoked(text) to service_role;
  end if;
end $$;

-- ===== 20261011000004_live_experience.sql =====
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

-- ===== 20261011000005_packs.sql =====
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

-- ===== 20261011000006_order_consent.sql =====
-- Autorización de datos en el pedido (Ley 1581, C-1 del contrato con Comercio Colombia):
-- texto exacto que vio el comprador, su versión (hash) y la fecha. Obligatoria para pedidos nuevos.
alter table orders add column if not exists consent_text text;
alter table orders add column if not exists consent_version text;
alter table orders add column if not exists consent_at timestamptz;
alter table orders drop constraint if exists orders_consent_check;
-- NOT VALID: los pedidos anteriores a esta migración no tenían casilla; los nuevos la exigen.
alter table orders add constraint orders_consent_check check (
  consent_text is not null and length(consent_text) between 10 and 700 and consent_text !~ '[[:cntrl:]]'
  and consent_version ~ '^[0-9a-f]{12}$' and consent_at is not null
) not valid;

-- ===== 20261011000007_upsell.sql =====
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

-- ===== 20261011000008_size_extras.sql =====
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

-- ===== 20261011000009_store_integration.sql =====
-- Integración con la tienda (contrato integracion-live-v1, P-36 / D-49).
--  * brands.store_key: clave de la marca integrada (el token va en el entorno: TIENDA_TOKEN_<CLAVE>).
--  * Los SKU van en products.options.skus («talla|color» → SKU), sin columna nueva.
--  * store_outbox: cola de envío (cuerpo congelado en el primer intento, reintentos, arriendo para varias instancias).
--  * orders.store_*: estado del pedido en la tienda, guía y transportadora (Pancake → Dropi, D-49).
--  * integration_nonces: firmas ya usadas (avisos de la tienda: supresión), contra reenvíos.

-- Los SKU por variante viven en products.options: se amplía el tope de tamaño (12 tallas × 20 colores).
alter table products drop constraint if exists products_options_shape;
alter table products add constraint products_options_shape check (jsonb_typeof(options) = 'object' and pg_column_size(options) < 32768);

alter table brands add column if not exists store_key text;
alter table brands drop constraint if exists brands_store_key_check;
alter table brands add constraint brands_store_key_check check (store_key is null or store_key ~ '^[a-z0-9_]{2,30}$');
create unique index if not exists brands_store_key_uq on brands (store_key) where store_key is not null;

alter table orders add column if not exists dane_code text;
alter table orders add column if not exists consent_store_version text;
alter table orders add column if not exists store_state text;          -- null = marca sin integrar
alter table orders add column if not exists store_code text;
alter table orders add column if not exists store_status text;         -- estado tal como lo dice la tienda
alter table orders add column if not exists store_total_cop integer;
alter table orders add column if not exists store_error text;
alter table orders add column if not exists store_guide text;
alter table orders add column if not exists store_carrier text;
alter table orders add column if not exists store_tracking_url text;
alter table orders add column if not exists store_checked_at timestamptz;
alter table orders add column if not exists suppressed_at timestamptz;
alter table orders add column if not exists store_send_after timestamptz;  -- tras la ventana del upsell
alter table orders drop constraint if exists orders_store_check;
alter table orders add constraint orders_store_check check (
  (store_state is null or store_state in ('pendiente_envio','enviado','por_revisar','rechazado_tienda','sin_enviar','config'))
  and (dane_code is null or dane_code ~ '^[0-9]{5}$')
  and (consent_store_version is null or length(consent_store_version) between 1 and 64)
  and (store_code is null or length(store_code) <= 60)
  and (store_status is null or store_status ~ '^[a-z_]{2,30}$')
  and (store_error is null or length(store_error) <= 300)
  and (store_guide is null or length(store_guide) <= 60)
  and (store_carrier is null or length(store_carrier) <= 60)
  and (store_tracking_url is null or (store_tracking_url ~ '^https://' and length(store_tracking_url) <= 500))
);
-- Restaurar lo que guardó un down anterior.
do $$
begin
  if to_regclass('public.orders_store_backup') is not null then
    update orders o set dane_code = b.data->>'dane_code', consent_store_version = b.data->>'consent_store_version',
           store_state = b.data->>'store_state', store_code = b.data->>'store_code', store_status = b.data->>'store_status',
           store_total_cop = (b.data->>'store_total_cop')::integer, store_error = b.data->>'store_error',
           store_guide = b.data->>'store_guide', store_carrier = b.data->>'store_carrier',
           store_tracking_url = b.data->>'store_tracking_url', suppressed_at = (b.data->>'suppressed_at')::timestamptz
      from orders_store_backup b where b.id = o.id;
    drop table orders_store_backup;
  end if;
end $$;
create index if not exists orders_store_poll_idx on orders (store_checked_at) where store_state = 'enviado';

create table if not exists store_outbox (
  order_id      uuid primary key references orders(id) on delete cascade,
  brand_id      uuid not null references brands(id) on delete restrict,
  body          jsonb,                       -- se congela en el primer intento (B9: mismo cuerpo siempre)
  attempts      integer not null default 0 check (attempts between 0 and 1000),
  next_at       timestamptz not null,
  locked_until  timestamptz,
  done_at       timestamptz,
  last_error    text check (last_error is null or length(last_error) <= 300),
  created_at    timestamptz not null default now(),
  check (body is null or (jsonb_typeof(body) = 'object' and pg_column_size(body) < 32768))
);
create index if not exists store_outbox_due_idx on store_outbox (next_at) where done_at is null;
alter table store_outbox enable row level security;

-- Al crear un pedido de marca integrada se encola en la MISMA transacción (nunca queda un pedido sin envío).
create or replace function orders_enqueue_store() returns trigger language plpgsql set search_path = public as $$
begin
  if new.store_state = 'pendiente_envio' then
    insert into store_outbox (order_id, brand_id, next_at) values (new.id, new.brand_id, coalesce(new.store_send_after, now()))
      on conflict (order_id) do nothing;
  end if;
  return new;
end $$;
revoke execute on function orders_enqueue_store() from public;
drop trigger if exists orders_enqueue_store on orders;
create trigger orders_enqueue_store after insert on orders for each row execute function orders_enqueue_store();

-- Toma hasta p_limit envíos vencidos con arriendo (varias instancias no envían el mismo a la vez).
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

create table if not exists integration_nonces (
  sig_hash   text primary key check (sig_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);
alter table integration_nonces enable row level security;

-- Registra una firma; false si ya se usó (reenvío). Purga las vencidas.
create or replace function nonce_use(p_hash text, p_ttl_seconds integer)
returns boolean language plpgsql set search_path = public as $$
declare n integer;
begin
  delete from integration_nonces where expires_at < now();
  insert into integration_nonces values (p_hash, now() + make_interval(secs => p_ttl_seconds)) on conflict do nothing;
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- Supresión de datos (Ley 1581) a pedido de la tienda: anonimiza los pedidos del titular en esa marca y borra sus
-- contactos «Avísame». Conserva montos, estados y la prueba de autorización (sin datos de contacto).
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

revoke execute on function outbox_claim(integer, integer), nonce_use(text, integer), suppress_subject(uuid, text, text) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on store_outbox, integration_nonces from %I', r);
      execute format('revoke execute on function outbox_claim(integer,integer), nonce_use(text,integer), suppress_subject(uuid,text,text) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on store_outbox, integration_nonces to service_role;
    grant execute on function outbox_claim(integer,integer), nonce_use(text,integer), suppress_subject(uuid,text,text) to service_role;
  end if;
end $$;

-- ===== 20261011000010_chat_followup.sql =====
-- Chat del live → panel y seguimiento automático (D-52).
--  * chat_messages: lo que escriben los visitantes (texto, teléfono/correo detectados, intención).
--  * leads: también nacen del chat (source='chat') CON autorización expresa; ref_code = identificador del enlace
--    personalizado; seguimiento (Botcake send_flow) en cola con arriendo, como store_outbox.
--  * orders.ref_code: el pedido que llegó por ese enlace (conversión del seguimiento).

create table if not exists chat_messages (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references campaigns(id) on delete cascade,
  brand_id     uuid not null references brands(id) on delete cascade,
  session_hash text check (session_hash is null or session_hash ~ '^[0-9a-f]{16,64}$'),
  viewer_name  text not null check (length(viewer_name) between 1 and 40 and viewer_name !~ '[[:cntrl:]]'),
  body         text not null check (length(body) between 1 and 200 and body !~ '[[:cntrl:]]'),
  phone        text check (phone is null or phone ~ '^573[0-9]{9}$'),
  email        text check (email is null or (length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  intent       text not null default 'otro' check (intent in ('compra','precio','talla','envio','pago','contacto','otro')),
  at_second    integer check (at_second is null or at_second between 0 and 86400),
  lead_id      uuid references leads(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists chat_messages_created on chat_messages (created_at desc);
create index if not exists chat_messages_phone on chat_messages (created_at desc) where phone is not null;
alter table chat_messages enable row level security;

alter table leads add column if not exists source text not null default 'avisame';
alter table leads add column if not exists ref_code text;
alter table leads add column if not exists intent text;
alter table leads add column if not exists followup_state text;
alter table leads add column if not exists followup_next_at timestamptz;
alter table leads add column if not exists followup_locked_until timestamptz;
alter table leads add column if not exists followup_at timestamptz;
alter table leads add column if not exists followup_error text;
alter table leads add column if not exists last_visit_at timestamptz;
alter table leads drop constraint if exists leads_followup_check;
alter table leads add constraint leads_followup_check check (
  source in ('avisame','chat')
  and (ref_code is null or ref_code ~ '^[a-z0-9]{10}$')
  and (intent is null or intent in ('compra','precio','talla','envio','pago','contacto','otro'))
  and (followup_state is null or followup_state in ('pendiente','enviado','sin_canal','fallido','compro'))
  and (followup_error is null or length(followup_error) <= 300)
);
create unique index if not exists leads_ref_code_uq on leads (ref_code) where ref_code is not null;
create index if not exists leads_followup_due on leads (followup_next_at) where followup_state = 'pendiente';

alter table orders add column if not exists ref_code text;
alter table orders drop constraint if exists orders_ref_check;
alter table orders add constraint orders_ref_check check (ref_code is null or ref_code ~ '^[a-z0-9]{10}$');
create index if not exists orders_ref_code on orders (ref_code) where ref_code is not null;

-- Autorización desde el chat: crea o reutiliza el contacto (uno por marca y número), le asigna un enlace propio
-- y programa el seguimiento. Devuelve el ref_code.
create or replace function chat_lead_upsert(
  p_message uuid, p_consent text, p_ref text, p_intent text, p_followup_at timestamptz
) returns text language plpgsql set search_path = public as $$
declare m chat_messages; v_lead uuid; v_ref text;
begin
  select * into m from chat_messages where id = p_message;
  if m.id is null or m.phone is null then raise exception 'mensaje sin teléfono' using errcode = '22023'; end if;
  insert into leads (request_id, brand_id, campaign_id, whatsapp, consent_text, source, ref_code, intent, followup_state, followup_next_at)
  values (gen_random_uuid(), m.brand_id, m.campaign_id, m.phone, p_consent, 'chat', p_ref, p_intent,
          case when p_followup_at is null then null else 'pendiente' end, p_followup_at)
  on conflict (brand_id, whatsapp) where whatsapp is not null do update
     set ref_code = coalesce(leads.ref_code, excluded.ref_code),
         intent = excluded.intent,
         consent_text = excluded.consent_text,
         campaign_id = excluded.campaign_id,
         followup_state = case when leads.followup_state in ('enviado','compro') then leads.followup_state else excluded.followup_state end,
         followup_next_at = case when leads.followup_state in ('enviado','compro') then leads.followup_next_at else excluded.followup_next_at end
  returning id, ref_code into v_lead, v_ref;
  update chat_messages set lead_id = v_lead where id = p_message;
  return v_ref;
end $$;

-- Toma seguimientos vencidos con arriendo (varias instancias no envían el mismo).
create or replace function followup_claim(p_limit integer, p_lease_seconds integer)
returns setof leads language sql set search_path = public as $$
  update leads l set followup_locked_until = now() + make_interval(secs => p_lease_seconds)
   where l.id in (
     select id from leads
      where followup_state = 'pendiente' and followup_next_at <= now()
        and (followup_locked_until is null or followup_locked_until < now())
      order by followup_next_at limit least(greatest(p_limit, 1), 50)
      for update skip locked)
  returning l.*;
$$;

revoke execute on function chat_lead_upsert(uuid, text, text, text, timestamptz), followup_claim(integer, integer) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on chat_messages from %I', r);
      execute format('revoke execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on chat_messages to service_role;
    grant update on leads to service_role;  -- seguimiento, visitas y autorización repetida
    grant execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer) to service_role;
  end if;
end $$;

-- ===== 20261011000011_a010_fixes.sql =====
-- Correcciones de la auditoría A-010 a la integración con la tienda (migración 9).
--  A10-01/02/10  La supresión cierra el envío pendiente, borra el cuerpo guardado, la guía y el rastreo, y también
--                los contactos «Avísame» por correo.
--  A10-03        No se puede agregar el upsell si el pedido ya salió (cuerpo congelado) o está saliendo (arriendo).
--  A10-04        Arriendo con dueño (locked_by): solo quien tomó el envío lo cierra.
--  A10-05        «Reintentar» reinicia el plazo de 72 h (retry_from).
--  A10-11        Firma + supresión en una sola transacción (si falla, la firma no queda gastada).
--  A10-12        Al reaplicar tras un down, se recrean los envíos pendientes que quedaron sin fila.

alter table store_outbox add column if not exists locked_by uuid;
alter table store_outbox add column if not exists retry_from timestamptz;

drop function if exists outbox_claim(integer, integer);
create or replace function outbox_claim(p_limit integer, p_lease_seconds integer, p_owner uuid)
returns setof store_outbox language sql set search_path = public as $$
  update store_outbox o set locked_until = now() + make_interval(secs => p_lease_seconds), locked_by = p_owner
   where o.order_id in (
     select order_id from store_outbox
      where done_at is null and next_at <= now() and (locked_until is null or locked_until < now())
      order by next_at limit least(greatest(p_limit, 1), 50)
      for update skip locked)
  returning o.*;
$$;

-- Upsell: solo mientras el pedido no haya salido ni esté saliendo hacia la tienda (atómico).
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

create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_phone text; v_ids uuid[]; v_emails text[]; n_orders integer; n_leads integer := 0; n integer;
begin
  if p_order_code is null and p_phone is null then raise exception 'falta titular' using errcode = '22023'; end if;
  if p_phone is not null then v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10); end if;
  if v_phone is null then
    select right(telefono, 10) into v_phone from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
  end if;
  select array_agg(id), array_agg(distinct lower(correo)) filter (where correo is not null) into v_ids, v_emails
    from orders
   where brand_id = p_brand and suppressed_at is null
     and ((p_order_code is not null and code = p_order_code) or (v_phone is not null and right(telefono, 10) = v_phone));
  -- El envío pendiente no sale con datos reales ni ficticios (A10-01/02); el cuerpo guardado se borra.
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null
   where order_id = any(coalesce(v_ids, '{}'));
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, store_guide = null, store_tracking_url = null, suppressed_at = now(), updated_at = now(),
         store_state = case when store_state in ('pendiente_envio','config') then 'por_revisar' else store_state end,
         store_error = case when store_state in ('pendiente_envio','config') then 'Datos suprimidos antes de enviar' else store_error end
   where id = any(coalesce(v_ids, '{}'));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  if v_emails is not null then
    delete from leads where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  return n_orders + n_leads;
end $$;

-- Firma de un solo uso + supresión en la misma transacción (A10-11). null = firma repetida.
create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
begin
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  return suppress_subject(p_brand, p_order_code, p_phone);
end $$;

-- Pedidos de marcas integradas que quedaron sin fila de envío (p. ej. tras un down/up de la migración 9).
insert into store_outbox (order_id, brand_id, next_at)
  select id, brand_id, now() from orders
   where store_state in ('pendiente_envio','config') and suppressed_at is null and deleted_at is null
  on conflict (order_id) do nothing;

revoke execute on function outbox_claim(integer, integer, uuid), order_add_upsell(uuid, text, integer, integer),
  suppress_subject(uuid, text, text), suppress_signed(text, integer, uuid, text, text) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function outbox_claim(integer,integer,uuid), suppress_signed(text,integer,uuid,text,text) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function outbox_claim(integer,integer,uuid), order_add_upsell(uuid,text,integer,integer),
      suppress_subject(uuid,text,text), suppress_signed(text,integer,uuid,text,text) to service_role;
  end if;
end $$;

-- ===== 20261011000012_a011_fixes.sql =====
-- Correcciones de la auditoría A-011 (chat y seguimiento, migración 10).
--  A11-04/09  Se vuelve a quitar UPDATE sobre leads al rol del servidor (A-008 H-09). Las escrituras del seguimiento
--             pasan por funciones SECURITY DEFINER acotadas. La autorización del chat se guarda en columnas propias
--             (chat_consent_text/at) y NUNCA pisa la de «Avísame» ni su campaña.
--  A11-02/05  Intentos contados; resultado incierto (tiempo agotado) → «revisar» sin reenviar; arriendo de 600 s
--             con dueño; solo el dueño cierra.
--  A11-01     Límites contra autorizar números ajenos: un número se autoriza como máximo 1 vez cada 7 días por marca.
--  A11-03     La supresión también borra el chat de esa persona; la purga diaria borra el chat de más de 180 días.
--  A11-12     La comparación «ya compró» usa la fecha de la autorización.

alter table leads add column if not exists chat_consent_text text;
alter table leads add column if not exists chat_consent_at timestamptz;
alter table leads add column if not exists followup_attempts integer not null default 0;
alter table leads add column if not exists followup_locked_by uuid;
alter table leads drop constraint if exists leads_followup_check;
alter table leads add constraint leads_followup_check check (
  source in ('avisame','chat')
  and (ref_code is null or ref_code ~ '^[a-z0-9]{10}$')
  and (intent is null or intent in ('compra','precio','talla','envio','pago','contacto','otro'))
  and (followup_state is null or followup_state in ('pendiente','enviado','sin_canal','fallido','compro','revisar'))
  and (followup_error is null or length(followup_error) <= 300)
  and followup_attempts between 0 and 100
  and (chat_consent_text is null or (length(chat_consent_text) between 20 and 600 and chat_consent_text !~ '[[:cntrl:]]'))
);

revoke update on leads from service_role;

-- Autorización desde el chat. Devuelve el ref_code, o null si ese número ya se autorizó hace menos de 7 días.
drop function if exists chat_lead_upsert(uuid, text, text, text, timestamptz);
create or replace function chat_lead_upsert(p_message uuid, p_consent text, p_ref text, p_intent text, p_followup_at timestamptz)
returns text language plpgsql security definer set search_path = public as $$
declare m chat_messages; l leads; v_ref text;
begin
  select * into m from chat_messages where id = p_message;
  if m.id is null or m.phone is null then raise exception 'mensaje sin teléfono' using errcode = '22023'; end if;
  select * into l from leads where brand_id = m.brand_id and whatsapp = m.phone for update;
  if l.id is null then
    insert into leads (request_id, brand_id, campaign_id, whatsapp, consent_text, source, ref_code, intent,
                       chat_consent_text, chat_consent_at, followup_state, followup_next_at)
    values (gen_random_uuid(), m.brand_id, m.campaign_id, m.phone, p_consent, 'chat', p_ref, p_intent,
            p_consent, now(), case when p_followup_at is null then null else 'pendiente' end, p_followup_at)
    returning * into l;
  else
    if l.chat_consent_at is not null and l.chat_consent_at > now() - interval '7 days' then
      update chat_messages set lead_id = l.id where id = p_message;
      return null; -- ya autorizado hace poco: no se programa otro mensaje (A11-01/02)
    end if;
    -- No se toca consent_text ni campaign_id del contacto existente (prueba de «Avísame», A11-04).
    update leads set ref_code = coalesce(ref_code, p_ref), intent = p_intent,
           chat_consent_text = p_consent, chat_consent_at = now(), followup_attempts = 0, followup_error = null,
           followup_state = case when followup_state = 'compro' then followup_state when p_followup_at is null then null else 'pendiente' end,
           followup_next_at = p_followup_at
     where id = l.id returning * into l;
  end if;
  update chat_messages set lead_id = l.id where id = p_message;
  return l.ref_code;
end $$;

drop function if exists followup_claim(integer, integer);
create or replace function followup_claim(p_limit integer, p_lease_seconds integer, p_owner uuid)
returns setof leads language sql security definer set search_path = public as $$
  update leads l set followup_locked_until = now() + make_interval(secs => p_lease_seconds), followup_locked_by = p_owner
   where l.id in (
     select id from leads
      where followup_state = 'pendiente' and followup_next_at <= now()
        and (followup_locked_until is null or followup_locked_until < now())
      order by followup_next_at limit least(greatest(p_limit, 1), 50)
      for update skip locked)
  returning l.*;
$$;

-- Cierre del seguimiento: solo el dueño del arriendo; los reintentos tienen tope (3).
create or replace function followup_finish(p_lead uuid, p_owner uuid, p_state text, p_error text, p_retry_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if p_state not in ('pendiente','enviado','sin_canal','fallido','compro','revisar') then raise exception 'estado' using errcode = '22023'; end if;
  update leads set
         followup_attempts = followup_attempts + case when p_state in ('enviado','pendiente','fallido','revisar') then 1 else 0 end,
         followup_state = case when p_state = 'pendiente' and followup_attempts + 1 >= 3 then 'fallido' else p_state end,
         followup_error = left(p_error, 300),
         followup_at = case when p_state = 'enviado' then now() else followup_at end,
         followup_next_at = case when p_state = 'pendiente' then now() + make_interval(secs => greatest(p_retry_seconds, 60)) else followup_next_at end,
         followup_locked_until = null, followup_locked_by = null
   where id = p_lead and followup_locked_by = p_owner;
  get diagnostics n = row_count;
  return n = 1;
end $$;

create or replace function ref_visit(p_ref text) returns boolean language sql security definer set search_path = public as $$
  update leads set last_visit_at = now() where ref_code = p_ref and p_ref ~ '^[a-z0-9]{10}$' returning true;
$$;

-- Supresión: además del pedido y los contactos, el chat de esa persona en la marca (A11-03).
create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_phone text; v_ids uuid[]; v_emails text[]; n_orders integer; n_leads integer := 0; n integer;
begin
  if p_order_code is null and p_phone is null then raise exception 'falta titular' using errcode = '22023'; end if;
  if p_phone is not null then v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10); end if;
  if v_phone is null then
    select right(telefono, 10) into v_phone from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
  end if;
  select array_agg(id), array_agg(distinct lower(correo)) filter (where correo is not null) into v_ids, v_emails
    from orders
   where brand_id = p_brand and suppressed_at is null
     and ((p_order_code is not null and code = p_order_code) or (v_phone is not null and right(telefono, 10) = v_phone));
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null
   where order_id = any(coalesce(v_ids, '{}'));
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, store_guide = null, store_tracking_url = null, suppressed_at = now(), updated_at = now(),
         store_state = case when store_state in ('pendiente_envio','config') then 'por_revisar' else store_state end,
         store_error = case when store_state in ('pendiente_envio','config') then 'Datos suprimidos antes de enviar' else store_error end
   where id = any(coalesce(v_ids, '{}'));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from chat_messages where brand_id = p_brand and right(phone, 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  if v_emails is not null then
    delete from chat_messages where brand_id = p_brand and lower(email) = any(v_emails);
    delete from leads where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  return n_orders + n_leads;
end $$;

-- Purga diaria: también el chat de más de 180 días (A11-03/07; P-39 propone 180 días).
create or replace function purge_old_data() returns jsonb language plpgsql set search_path = public as $$
declare a int; e int; o int; l int; s int; c int;
begin
  delete from submit_attempts where created_at < now() - interval '1 day';
  get diagnostics a = row_count;
  delete from events where created_at < now() - interval '180 days';
  get diagnostics e = row_count;
  update orders set nombres = 'anonimizado', telefono = '3000000000', direccion = 'anonimizada',
         complemento = '', correo = null,
         status = case when status in ('entregado','rechazado','cancelado') then status else 'cancelado' end
   where created_at < now() - interval '365 days' and nombres <> 'anonimizado';
  get diagnostics o = row_count;
  delete from admin_login_attempts where created_at < now() - interval '1 day';
  get diagnostics l = row_count;
  delete from admin_revoked_sessions where expires_at < now();
  get diagnostics s = row_count;
  delete from chat_messages where created_at < now() - interval '180 days';
  get diagnostics c = row_count;
  return jsonb_build_object('intentos', a, 'eventos', e, 'pedidos_anonimizados', o, 'intentos_login', l, 'sesiones_revocadas', s, 'chat', c);
end $$;

revoke execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer,uuid),
  followup_finish(uuid,uuid,text,text,integer), ref_visit(text) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer,uuid), followup_finish(uuid,uuid,text,text,integer), ref_visit(text) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer,uuid),
      followup_finish(uuid,uuid,text,text,integer), ref_visit(text) to service_role;
  end if;
end $$;

-- ===== 20261011000013_a012_fixes.sql =====
-- Correcciones de la auditoría A-012 (checkout).
--  A12-02  Upsell: la decisión (aceptar o rechazar) es una sola. «No, gracias» la fija (order_upsell_decline) y después
--          ya no se puede aceptar con el mismo permiso; tampoco si la conversión ya salió (capi_sent_at).
--          La ventana se guarda en el pedido al crearlo (upsell_until), no se recalcula con la campaña actual.

alter table orders add column if not exists upsell_until timestamptz;
alter table orders add column if not exists upsell_decided_at timestamptz;

create or replace function order_add_upsell(p_order uuid, p_name text, p_cop integer, p_window_seconds integer)
returns integer language plpgsql set search_path = public as $$
declare v_total integer;
begin
  if p_cop <= 0 or p_window_seconds < 1 then raise exception 'parámetros inválidos' using errcode = '22023'; end if;
  update orders set upsell_name = p_name, upsell_cop = p_cop, total_cop = total_cop + p_cop, upsell_decided_at = now()
   where id = p_order and upsell_cop = 0 and status = 'capturado' and deleted_at is null and suppressed_at is null
     and upsell_decided_at is null and capi_sent_at is null
     and coalesce(upsell_until, created_at + make_interval(secs => p_window_seconds)) > now()
     and not exists (select 1 from store_outbox s where s.order_id = p_order
                      and (s.body is not null or s.done_at is not null or (s.locked_until is not null and s.locked_until > now())))
  returning total_cop into v_total;
  return v_total;
end $$;

-- «No, gracias»: fija la decisión. Devuelve true si la registró ahora.
create or replace function order_upsell_decline(p_order uuid)
returns boolean language sql set search_path = public as $$
  update orders set upsell_decided_at = now() where id = p_order and upsell_decided_at is null returning true;
$$;

revoke execute on function order_upsell_decline(uuid) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function order_upsell_decline(uuid) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function order_upsell_decline(uuid) to service_role;
  end if;
end $$;

-- ===== 20261011000014_brand_lives.sql =====
-- Resumen de los lives de una marca para la sección «🔴 Live» del panel de la tienda (LIVE-EN-PANEL-TIENDA.md).
-- Solo cifras agregadas: sin datos de compradores. Ventas = pedidos no cancelados ni rechazados.
create or replace function brand_live_summary(p_brand uuid, p_since timestamptz, p_until timestamptz)
returns table (slug text, nombre text, estado text, visitas bigint, pedidos bigint, ventas_cop bigint, upsell_pct numeric, creado timestamptz)
language sql stable set search_path = public as $$
  with ev as (
    select e.campaign_id, count(distinct e.session_id) as visitas
      from events e join campaigns c on c.id = e.campaign_id
     where c.brand_id = p_brand and e.type = 'view' and e.created_at >= p_since and e.created_at < p_until
     group by e.campaign_id
  ), od as (
    select o.campaign_id, count(*) as pedidos,
           coalesce(sum(o.total_cop), 0) as ventas,
           count(*) filter (where o.upsell_cop > 0) as con_upsell
      from orders o
     where o.brand_id = p_brand and o.deleted_at is null and o.status not in ('cancelado','rechazado')
       and o.created_at >= p_since and o.created_at < p_until
     group by o.campaign_id
  )
  select c.slug, c.internal_name, c.status, coalesce(ev.visitas, 0), coalesce(od.pedidos, 0), coalesce(od.ventas, 0)::bigint,
         case when coalesce(od.pedidos, 0) = 0 then 0 else round(100.0 * od.con_upsell / od.pedidos, 1) end,
         c.created_at
    from campaigns c
    left join ev on ev.campaign_id = c.id
    left join od on od.campaign_id = c.id
   where c.brand_id = p_brand
   order by c.status = 'published' desc, c.created_at desc
   limit 200
$$;

revoke execute on function brand_live_summary(uuid, timestamptz, timestamptz) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function brand_live_summary(uuid,timestamptz,timestamptz) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function brand_live_summary(uuid,timestamptz,timestamptz) to service_role;
  end if;
end $$;

-- ===== 20261011000015_brand_domain.sql =====
-- Dominio propio del live por marca (D-59): lo configura la tienda desde su sección «🔴 Live».
-- Solo se sirve cuando el DNS demuestra que la marca controla el dominio (registro TXT con el código de verificación).
alter table brands add column if not exists live_domain text;
alter table brands add column if not exists live_domain_token text;
alter table brands add column if not exists live_domain_verified_at timestamptz;
alter table brands drop constraint if exists brands_live_domain_check;
alter table brands add constraint brands_live_domain_check check (
  (live_domain is null or (live_domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$' and length(live_domain) <= 253))
  and (live_domain_token is null or live_domain_token ~ '^[a-f0-9]{32}$')
  and (live_domain_verified_at is null or live_domain is not null)
);
create unique index if not exists brands_live_domain_key on brands (live_domain) where live_domain is not null;

-- ===== 20261011000016_domain_phases.sql =====
-- Correcciones de A-014 al dominio propio (D-59):
--  A14-01  El dominio solo es exclusivo cuando está VERIFICADO (nadie bloquea el de otro registrándolo primero);
--          los pendientes caducan (set_at) y los verificados se revisan (fail_at: desde cuándo falta el TXT).
--  A14-03  Activación en dos fases: TXT verificado → https respondiendo (active_at). Solo un dominio activo se sirve
--          y se usa en enlaces.
alter table brands add column if not exists live_domain_set_at timestamptz;
alter table brands add column if not exists live_domain_active_at timestamptz;
alter table brands add column if not exists live_domain_fail_at timestamptz;
update brands set live_domain_set_at = coalesce(live_domain_set_at, now()) where live_domain is not null;
update brands set live_domain_active_at = coalesce(live_domain_active_at, live_domain_verified_at) where live_domain_verified_at is not null;
drop index if exists brands_live_domain_key;
create unique index if not exists brands_live_domain_verified_key on brands (live_domain) where live_domain_verified_at is not null;
alter table brands drop constraint if exists brands_live_domain_phase_check;
alter table brands add constraint brands_live_domain_phase_check check (
  (live_domain_active_at is null or live_domain_verified_at is not null)
  and (live_domain is null or live_domain_set_at is not null)
);

-- ===== 20261011000017_brand_lives_v2.sql =====
-- Resumen de lives v2 (RESPUESTA-4 de la tienda, A1/A2): sin dinero (lo calcula la tienda con sus pedidos); visitas
-- reales (sesiones distintas con evento «view»: los usuarios y espectadores simulados nunca generan eventos) y los
-- pedidos que se quedaron en Live. La v1 (migración 14) se conserva para no romper a quien la use.
create or replace function brand_live_summary_v2(p_brand uuid, p_since timestamptz, p_until timestamptz)
returns table (campana_id uuid, slug text, nombre text, estado text, visitas bigint,
               por_revisar bigint, rechazados_tienda bigint, sin_enviar bigint, actualizado timestamptz)
language sql stable set search_path = public as $$
  with ev as (
    select e.campaign_id, count(distinct e.session_id) as visitas, max(e.created_at) as ult
      from events e join campaigns c on c.id = e.campaign_id
     where c.brand_id = p_brand and e.type = 'view' and e.created_at >= p_since and e.created_at < p_until
     group by e.campaign_id
  ), od as (
    select o.campaign_id,
           count(*) filter (where o.store_state in ('por_revisar','config')) as por_revisar,
           count(*) filter (where o.store_state = 'rechazado_tienda') as rechazados,
           count(*) filter (where o.store_state = 'sin_enviar'
                              or (o.store_state = 'pendiente_envio' and o.created_at < now() - interval '1 hour')) as sin_enviar,
           max(o.created_at) as ult
      from orders o
     where o.brand_id = p_brand and o.deleted_at is null and o.created_at >= p_since and o.created_at < p_until
     group by o.campaign_id
  )
  select c.id, c.slug, c.internal_name, c.status, coalesce(ev.visitas, 0),
         coalesce(od.por_revisar, 0), coalesce(od.rechazados, 0), coalesce(od.sin_enviar, 0),
         greatest(c.created_at, ev.ult, od.ult)
    from campaigns c
    left join ev on ev.campaign_id = c.id
    left join od on od.campaign_id = c.id
   where c.brand_id = p_brand
   order by c.status = 'published' desc, c.created_at desc
   limit 200
$$;

revoke execute on function brand_live_summary_v2(uuid, timestamptz, timestamptz) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function brand_live_summary_v2(uuid,timestamptz,timestamptz) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function brand_live_summary_v2(uuid,timestamptz,timestamptz) to service_role;
  end if;
end $$;

-- ===== 20261012000018_live_suppressions.sql =====
-- Supresión pedida directamente a Live (Ley 1581) y su reenvío a la tienda (T3, RESPUESTA-5 §4).
-- El operador registra en el panel una solicitud que llegó a Live: Live suprime lo suyo (suppress_subject) y, si la marca
-- está integrada, deja en la MISMA transacción un reenvío para la tienda (cola con arriendo, como store_outbox).
-- El dato del titular (pedido LV-… o WhatsApp) solo se guarda mientras falta reenviarlo; después queda su hash.
create table if not exists store_suppressions (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  kind text not null check (kind in ('pedido', 'whatsapp')),
  pedido_live text check (pedido_live ~ '^LV-[0-9A-F]{8}$'),
  whatsapp text check (whatsapp ~ '^3[0-9]{9}$'),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  local_records integer not null default 0 check (local_records >= 0),
  state text not null check (state in ('local', 'pendiente', 'enviado', 'fallido')),
  attempts integer not null default 0 check (attempts >= 0),
  next_at timestamptz not null default now(),
  locked_until timestamptz,
  locked_by uuid,
  last_error text check (char_length(last_error) <= 300),
  store_request text check (char_length(store_request) <= 80),
  store_deadline date,
  created_at timestamptz not null default now(),
  retry_from timestamptz,
  sent_at timestamptz,
  -- Mientras se puede reenviar (pendiente o fallido) el dato está; solo local o ya enviado, no.
  constraint store_suppressions_subject check (
    case when state in ('pendiente', 'fallido')
      then (kind = 'pedido' and pedido_live is not null and whatsapp is null) or (kind = 'whatsapp' and whatsapp is not null and pedido_live is null)
      else pedido_live is null and whatsapp is null end)
);
-- La misma solicitud repetida mientras está pendiente no se duplica.
create unique index if not exists store_suppressions_pending_uq on store_suppressions (brand_id, subject_hash) where state = 'pendiente';
create index if not exists store_suppressions_due on store_suppressions (next_at) where state = 'pendiente';
create index if not exists store_suppressions_recent on store_suppressions (created_at desc);
alter table store_suppressions enable row level security;

create or replace function suppress_direct(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_integrated boolean; v_kind text; v_hash text; v_id uuid; n integer;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if;
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10);
    if v_phone !~ '^3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  select store_key is not null into v_integrated from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  v_kind := case when p_order_code is not null then 'pedido' else 'whatsapp' end;
  v_hash := encode(sha256(convert_to(v_kind || ':' || coalesce(p_order_code, v_phone), 'UTF8')), 'hex');
  n := suppress_subject(p_brand, p_order_code, v_phone);
  if v_integrated then
    insert into store_suppressions (brand_id, kind, pedido_live, whatsapp, subject_hash, local_records, state)
    values (p_brand, v_kind, p_order_code, v_phone, v_hash, n, 'pendiente')
    on conflict (brand_id, subject_hash) where state = 'pendiente' do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from store_suppressions where brand_id = p_brand and subject_hash = v_hash and state = 'pendiente';
      update store_suppressions set local_records = local_records + n where id = v_id;
    end if;
  else
    insert into store_suppressions (brand_id, kind, subject_hash, local_records, state)
    values (p_brand, v_kind, v_hash, n, 'local') returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'registros', n, 'reenvio', v_integrated);
end $$;

create or replace function suppression_claim(p_limit integer, p_lease_seconds integer, p_owner uuid)
returns table (id uuid, brand_id uuid, store_key text, pedido_live text, whatsapp text, attempts integer, created_at timestamptz, retry_from timestamptz)
language sql set search_path = public as $$
  with c as (
    update store_suppressions s set locked_until = now() + make_interval(secs => p_lease_seconds), locked_by = p_owner
     where s.id in (
       select x.id from store_suppressions x
        where x.state = 'pendiente' and x.next_at <= now() and (x.locked_until is null or x.locked_until < now())
        order by x.next_at limit least(greatest(p_limit, 1), 50)
        for update skip locked)
    returning s.*)
  select c.id, c.brand_id, b.store_key, c.pedido_live, c.whatsapp, c.attempts, c.created_at, c.retry_from
    from c join brands b on b.id = c.brand_id;
$$;

-- Solo quien tomó el reenvío lo cierra. Enviado → se borra el dato del titular (queda el hash).
create or replace function suppression_finish(p_id uuid, p_owner uuid, p_state text, p_attempts integer, p_next_at timestamptz,
                                              p_error text, p_request text, p_deadline date)
returns boolean language plpgsql set search_path = public as $$
begin
  if p_state not in ('pendiente', 'enviado', 'fallido') then raise exception 'estado' using errcode = '22023'; end if;
  update store_suppressions set
    state = p_state, attempts = greatest(p_attempts, 0), locked_until = null, locked_by = null,
    next_at = case when p_state = 'pendiente' then coalesce(p_next_at, now()) else next_at end,
    last_error = case when p_state = 'enviado' then null else left(p_error, 300) end,
    store_request = case when p_state = 'enviado' then left(p_request, 80) else store_request end,
    store_deadline = case when p_state = 'enviado' then p_deadline else store_deadline end,
    sent_at = case when p_state = 'enviado' then now() else sent_at end,
    pedido_live = case when p_state = 'enviado' then null else pedido_live end,
    whatsapp = case when p_state = 'enviado' then null else whatsapp end
   where id = p_id and locked_by = p_owner and state = 'pendiente';
  return found;
end $$;

-- «Reintentar» (panel): un fallido vuelve a la cola con 72 h nuevas.
create or replace function suppression_retry(p_id uuid)
returns boolean language plpgsql set search_path = public as $$
begin
  update store_suppressions set state = 'pendiente', next_at = now(), retry_from = now(), last_error = null, locked_until = null, locked_by = null
   where id = p_id and state = 'fallido'
     and not exists (select 1 from store_suppressions o where o.brand_id = store_suppressions.brand_id
                       and o.subject_hash = store_suppressions.subject_hash and o.state = 'pendiente');
  return found;
end $$;

revoke all on store_suppressions from public;
revoke execute on function suppress_direct(uuid, text, text), suppression_claim(integer, integer, uuid),
  suppression_finish(uuid, uuid, text, integer, timestamptz, text, text, date), suppression_retry(uuid) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on store_suppressions from %I', r);
      execute format('revoke execute on function suppress_direct(uuid,text,text), suppression_claim(integer,integer,uuid), suppression_finish(uuid,uuid,text,integer,timestamptz,text,text,date), suppression_retry(uuid) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select on store_suppressions to service_role;
    grant execute on function suppress_direct(uuid,text,text), suppression_claim(integer,integer,uuid), suppression_finish(uuid,uuid,text,integer,timestamptz,text,text,date), suppression_retry(uuid) to service_role;
  end if;
end $$;

-- ===== 20261012000019_suppress_email.sql =====
-- P-29: supresión por correo (Ley 1581). Para contactos «Avísame» que solo dejaron correo y pedidos con ese correo.
-- Solo en Live: la tienda no recibe solicitudes por correo (RESPUESTA-5 §4). Los pedidos con ese correo se suprimen
-- igual que «por pedido» y, si la marca vende por la tienda, cada uno queda en la cola de reenvío (por pedido).
alter table store_suppressions drop constraint if exists store_suppressions_kind_check;
alter table store_suppressions add constraint store_suppressions_kind_check check (kind in ('pedido', 'whatsapp', 'correo'));

-- suppress_subject: igual que en la migración 12, pero ahora cuenta también los mensajes del chat borrados por correo.
create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_phone text; v_ids uuid[]; v_emails text[]; n_orders integer; n_leads integer := 0; n integer;
begin
  if p_order_code is null and p_phone is null then raise exception 'falta titular' using errcode = '22023'; end if;
  if p_phone is not null then v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10); end if;
  if v_phone is null then
    select right(telefono, 10) into v_phone from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
  end if;
  select array_agg(id), array_agg(distinct lower(correo)) filter (where correo is not null) into v_ids, v_emails
    from orders
   where brand_id = p_brand and suppressed_at is null
     and ((p_order_code is not null and code = p_order_code) or (v_phone is not null and right(telefono, 10) = v_phone));
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null
   where order_id = any(coalesce(v_ids, '{}'));
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, store_guide = null, store_tracking_url = null, suppressed_at = now(), updated_at = now(),
         store_state = case when store_state in ('pendiente_envio','config') then 'por_revisar' else store_state end,
         store_error = case when store_state in ('pendiente_envio','config') then 'Datos suprimidos antes de enviar' else store_error end
   where id = any(coalesce(v_ids, '{}'));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from chat_messages where brand_id = p_brand and right(phone, 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  if v_emails is not null then
    delete from chat_messages where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n; -- P-29: también se cuentan los mensajes del chat por correo
    delete from leads where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  return n_orders + n_leads;
end $$;

create or replace function suppress_email(p_brand uuid, p_email text)
returns jsonb language plpgsql set search_path = public as $$
declare v_email text := lower(btrim(coalesce(p_email, ''))); v_codes text[]; c text; n integer := 0; m integer; v_id uuid;
begin
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]{1,64}@[^@[:space:]]{1,190}\.[^@[:space:]]{2,63}$' then
    raise exception 'correo no válido' using errcode = '22023';
  end if;
  perform 1 from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  select array_agg(code) into v_codes from orders where brand_id = p_brand and suppressed_at is null and lower(correo) = v_email;
  foreach c in array coalesce(v_codes, '{}') loop
    n := n + (suppress_direct(p_brand, c, null) ->> 'registros')::integer; -- incluye el reenvío por pedido si está integrada
  end loop;
  delete from leads where brand_id = p_brand and lower(email) = v_email;
  get diagnostics m = row_count; n := n + m;
  delete from chat_messages where brand_id = p_brand and lower(email) = v_email;
  get diagnostics m = row_count; n := n + m;
  insert into store_suppressions (brand_id, kind, subject_hash, local_records, state)
  values (p_brand, 'correo', encode(sha256(convert_to('correo:' || v_email, 'UTF8')), 'hex'), n, 'local')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'registros', n, 'pedidos', coalesce(array_length(v_codes, 1), 0));
end $$;

revoke execute on function suppress_email(uuid, text) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function suppress_email(uuid,text) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function suppress_email(uuid,text) to service_role;
  end if;
end $$;

-- ===== 20261012000020_suppressions_a017.sql =====
-- A-017 sobre las supresiones (D-67/D-68). Revertir: 20261012000020_suppressions_a017.down.sql.
-- A17-01: suppress_signed (la supresión que llega de la tienda) exige un solo titular, como la ruta.
-- A17-04: no se guarda ni el hash del titular: un hash sin clave de un pedido o de un celular se revierte por fuerza bruta.
--         Mientras falta reenviar, la fila tiene el dato; después solo quedan fecha, marca, tipo, conteo y el número de la tienda.
-- A17-05: la misma persona no se duplica mientras su dato sigue guardado (pendiente o fallida): se suma o se reabre.
create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  return suppress_subject(p_brand, p_order_code, p_phone);
end $$;

-- Duplicados activos que ya existan (misma persona pendiente y fallida): queda una (la pendiente o la más reciente) con el conteo sumado.
with d as (
  select id, local_records, first_value(id) over w as keep, row_number() over w as rn
    from store_suppressions
   where state in ('pendiente', 'fallido')
  window w as (partition by brand_id, kind, coalesce(pedido_live, whatsapp) order by (state = 'pendiente') desc, created_at desc)
), m as (
  update store_suppressions s set local_records = s.local_records + x.extra
    from (select keep, sum(local_records) as extra from d where rn > 1 group by keep) x
   where s.id = x.keep
  returning s.id
)
delete from store_suppressions s using d where s.id = d.id and d.rn > 1;

drop index if exists store_suppressions_pending_uq;
alter table store_suppressions drop column if exists subject_hash;
create unique index if not exists store_suppressions_active_uq
  on store_suppressions (brand_id, kind, (coalesce(pedido_live, whatsapp))) where state in ('pendiente', 'fallido');

create or replace function suppress_direct(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_integrated boolean; v_kind text; v_id uuid; n integer;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if;
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10);
    if v_phone !~ '^3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  select store_key is not null into v_integrated from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  v_kind := case when p_order_code is not null then 'pedido' else 'whatsapp' end;
  n := suppress_subject(p_brand, p_order_code, v_phone);
  if v_integrated then
    insert into store_suppressions (brand_id, kind, pedido_live, whatsapp, local_records, state)
    values (p_brand, v_kind, p_order_code, v_phone, n, 'pendiente')
    on conflict (brand_id, kind, (coalesce(pedido_live, whatsapp))) where state in ('pendiente', 'fallido') do nothing
    returning id into v_id;
    if v_id is null then
      -- A17-05: ya hay una del mismo titular con el dato guardado: se suma y, si había fallado, se reabre con 72 h nuevas.
      update store_suppressions set local_records = local_records + n, state = 'pendiente',
             next_at = case when state = 'fallido' then now() else next_at end,
             retry_from = case when state = 'fallido' then now() else retry_from end,
             last_error = case when state = 'fallido' then null else last_error end
       where brand_id = p_brand and kind = v_kind and coalesce(pedido_live, whatsapp) = coalesce(p_order_code, v_phone)
         and state in ('pendiente', 'fallido')
      returning id into v_id;
    end if;
  else
    insert into store_suppressions (brand_id, kind, local_records, state) values (p_brand, v_kind, n, 'local') returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'registros', n, 'reenvio', v_integrated);
end $$;

create or replace function suppression_retry(p_id uuid)
returns boolean language plpgsql set search_path = public as $$
begin
  -- El índice único ya impide que la misma persona esté a la vez pendiente y fallida (A17-05).
  update store_suppressions set state = 'pendiente', next_at = now(), retry_from = now(), last_error = null, locked_until = null, locked_by = null
   where id = p_id and state = 'fallido';
  return found;
end $$;

create or replace function suppress_email(p_brand uuid, p_email text)
returns jsonb language plpgsql set search_path = public as $$
declare v_email text := lower(btrim(coalesce(p_email, ''))); v_codes text[]; c text; n integer := 0; m integer; v_id uuid;
begin
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]{1,64}@[^@[:space:]]{1,190}\.[^@[:space:]]{2,63}$' then
    raise exception 'correo no válido' using errcode = '22023';
  end if;
  perform 1 from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  select array_agg(code) into v_codes from orders where brand_id = p_brand and suppressed_at is null and lower(correo) = v_email;
  foreach c in array coalesce(v_codes, '{}') loop
    n := n + (suppress_direct(p_brand, c, null) ->> 'registros')::integer; -- incluye el reenvío por pedido si está integrada
  end loop;
  delete from leads where brand_id = p_brand and lower(email) = v_email;
  get diagnostics m = row_count; n := n + m;
  delete from chat_messages where brand_id = p_brand and lower(email) = v_email;
  get diagnostics m = row_count; n := n + m;
  insert into store_suppressions (brand_id, kind, local_records, state)
  values (p_brand, 'correo', n, 'local')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'registros', n, 'pedidos', coalesce(array_length(v_codes, 1), 0));
end $$;

-- ===== 20261012000021_a018.sql =====
-- A-018 sobre supresiones y envíos a la tienda. Revertir: 20261012000021_a018.down.sql.
-- A18-04: lo que Live suprime es lo que la tienda recibe: una supresión por pedido (o por correo, que llama a
--         suppress_direct por cada pedido) reenvía también los otros pedidos del mismo titular (mismo celular).
-- A18-02: suppress_signed exige el titular con la forma que Live emite (LV- + 8 hex, o celular 3XXXXXXXXX con o sin 57)
--         antes de gastar la firma.
-- A18-01: la supresión quita también el arriendo del envío (locked_by): el ciclo que ya había tomado el pedido no puede
--         volver a guardar el cuerpo con los datos ni pasar la barrera previa al envío (outboxStillMine).
create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_phone text; v_ids uuid[]; v_emails text[]; n_orders integer; n_leads integer := 0; n integer;
begin
  if p_order_code is null and p_phone is null then raise exception 'falta titular' using errcode = '22023'; end if;
  if p_phone is not null then v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10); end if;
  if v_phone is null then
    select right(telefono, 10) into v_phone from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
  end if;
  select array_agg(id), array_agg(distinct lower(correo)) filter (where correo is not null) into v_ids, v_emails
    from orders
   where brand_id = p_brand and suppressed_at is null
     and ((p_order_code is not null and code = p_order_code) or (v_phone is not null and right(telefono, 10) = v_phone));
  -- A18-01: también se quita el arriendo: el ciclo que lo tenía ya no puede guardar el cuerpo ni pasar la barrera de envío.
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null, locked_by = null
   where order_id = any(coalesce(v_ids, '{}'));
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, store_guide = null, store_tracking_url = null, suppressed_at = now(), updated_at = now(),
         store_state = case when store_state in ('pendiente_envio','config') then 'por_revisar' else store_state end,
         store_error = case when store_state in ('pendiente_envio','config') then 'Datos suprimidos antes de enviar' else store_error end
   where id = any(coalesce(v_ids, '{}'));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from chat_messages where brand_id = p_brand and right(phone, 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  if v_emails is not null then
    delete from chat_messages where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n; -- P-29: también se cuentan los mensajes del chat por correo
    delete from leads where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  return n_orders + n_leads;
end $$;

create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_digits text;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  -- A18-02: el titular con la forma que Live emite, ANTES de gastar la firma.
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_digits := regexp_replace(p_phone, '\D', '', 'g');
    if v_digits !~ '^(57)?3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  return suppress_subject(p_brand, p_order_code, case when p_phone is null then null else right(v_digits, 10) end);
end $$;

create or replace function suppression_enqueue(p_brand uuid, p_kind text, p_order_code text, p_phone text, p_records integer)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  insert into store_suppressions (brand_id, kind, pedido_live, whatsapp, local_records, state)
  values (p_brand, p_kind, p_order_code, p_phone, greatest(p_records, 0), 'pendiente')
  on conflict (brand_id, kind, (coalesce(pedido_live, whatsapp))) where state in ('pendiente', 'fallido') do nothing
  returning id into v_id;
  if v_id is null then
    -- Ya hay una de la misma persona con el dato guardado (A17-05): se suma y, si había fallado, se reabre con 72 h
    -- nuevas y sin arriendo (A-018, comprobación sin hallazgo: defensa).
    update store_suppressions set local_records = local_records + greatest(p_records, 0), state = 'pendiente',
           next_at = case when state = 'fallido' then now() else next_at end,
           retry_from = case when state = 'fallido' then now() else retry_from end,
           last_error = case when state = 'fallido' then null else last_error end,
           locked_until = case when state = 'fallido' then null else locked_until end,
           locked_by = case when state = 'fallido' then null else locked_by end
     where brand_id = p_brand and kind = p_kind and coalesce(pedido_live, whatsapp) = coalesce(p_order_code, p_phone)
       and state in ('pendiente', 'fallido')
    returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function suppress_direct(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_integrated boolean; v_kind text; v_id uuid; n integer; v_holder text; v_more text[]; c text;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if;
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10);
    if v_phone !~ '^3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  select store_key is not null into v_integrated from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  v_kind := case when p_order_code is not null then 'pedido' else 'whatsapp' end;
  if v_kind = 'pedido' then
    -- A18-04: suppress_subject suprime también los otros pedidos del mismo titular (mismo celular). Se anotan ANTES para
    -- reenviarlos uno por uno: lo que Live suprime es lo que la tienda recibe.
    select right(telefono, 10) into v_holder from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
    if v_holder is not null then
      select array_agg(code order by code) into v_more from orders
       where brand_id = p_brand and suppressed_at is null and code <> p_order_code and right(telefono, 10) = v_holder
         and code ~ '^LV-[0-9A-F]{8}$';
    end if;
  end if;
  n := suppress_subject(p_brand, p_order_code, v_phone);
  if v_integrated then
    v_id := suppression_enqueue(p_brand, v_kind, p_order_code, v_phone, n);
    foreach c in array coalesce(v_more, '{}') loop
      perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
    end loop;
  else
    insert into store_suppressions (brand_id, kind, local_records, state) values (p_brand, v_kind, n, 'local') returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'registros', n, 'reenvio', v_integrated);
end $$;

revoke execute on function suppression_enqueue(uuid, text, text, text, integer) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function suppression_enqueue(uuid,text,text,text,integer) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function suppression_enqueue(uuid,text,text,text,integer) to service_role;
  end if;
end $$;

-- ===== 20261012000022_a019.sql =====
-- A-019 sobre el envío de pedidos y las supresiones. Revertir: 20261012000022_a019.down.sql.
-- A19-01: la barrera previa al envío y el congelado del cuerpo se deciden EN LA BASE (con su reloj): solo si el envío sigue
--         abierto, es de este ciclo y el arriendo no venció. La barrera además renueva el arriendo para la duración del envío,
--         así ningún otro ciclo lo toma mientras viaja.
create or replace function outbox_freeze(p_order uuid, p_owner uuid, p_body jsonb)
returns jsonb language plpgsql set search_path = public as $$
declare v jsonb;
begin
  update store_outbox set body = coalesce(body, p_body)
   where order_id = p_order and locked_by = p_owner and done_at is null and locked_until > now()
  returning body into v;
  return v; -- null: ya no es de este ciclo, venció o lo cerró una supresión
end $$;

create or replace function outbox_fence(p_order uuid, p_owner uuid, p_lease_seconds integer)
returns boolean language plpgsql set search_path = public as $$
begin
  update store_outbox set locked_until = now() + make_interval(secs => greatest(coalesce(p_lease_seconds, 300), 30))
   where order_id = p_order and locked_by = p_owner and done_at is null and locked_until > now();
  return found;
end $$;

revoke execute on function outbox_freeze(uuid, uuid, jsonb) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function outbox_freeze(uuid,uuid,jsonb) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function outbox_freeze(uuid,uuid,jsonb) to service_role;
  end if;
end $$;
revoke execute on function outbox_fence(uuid, uuid, integer) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function outbox_fence(uuid,uuid,integer) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function outbox_fence(uuid,uuid,integer) to service_role;
  end if;
end $$;

-- A19-02: un pedido suprimido no recupera datos personales: ninguna escritura posterior (por ejemplo, la consulta de
--         estados a la tienda) puede volver a poner nombre, teléfono, dirección, correo, guía o rastreo, ni quitar la marca.
create or replace function orders_keep_suppressed()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.suppressed_at is not null then
    new.suppressed_at := old.suppressed_at;
    new.nombres := old.nombres; new.telefono := old.telefono; new.direccion := old.direccion;
    new.complemento := old.complemento; new.correo := old.correo;
    new.store_guide := null; new.store_tracking_url := null;
  end if;
  return new;
end $$;
drop trigger if exists orders_keep_suppressed on orders;
create trigger orders_keep_suppressed before update on orders for each row execute function orders_keep_suppressed();

-- A19-03: si al suprimir había un envío en curso, la tienda recibe la supresión de ese pedido después del pedido
--         (pedida a Live o por la propia tienda). Resto igual que en la migración 21.
create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_phone text; v_ids uuid[]; v_emails text[]; n_orders integer; n_leads integer := 0; n integer; v_flight record; v_sid uuid;
begin
  if p_order_code is null and p_phone is null then raise exception 'falta titular' using errcode = '22023'; end if;
  if p_phone is not null then v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10); end if;
  if v_phone is null then
    select right(telefono, 10) into v_phone from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
  end if;
  select array_agg(id), array_agg(distinct lower(correo)) filter (where correo is not null) into v_ids, v_emails
    from orders
   where brand_id = p_brand and suppressed_at is null
     and ((p_order_code is not null and code = p_order_code) or (v_phone is not null and right(telefono, 10) = v_phone));
  -- A19-03: envíos en curso (arriendo vigente con el cuerpo ya congelado): su POST puede llegar a la tienda. Se programa el
  -- reenvío de la supresión de ESE pedido para cuando venza el arriendo (+30 s): la tienda la recibe después del pedido.
  for v_flight in
    select o.code, x.locked_until from store_outbox x join orders o on o.id = x.order_id
     where x.order_id = any(coalesce(v_ids, '{}')) and x.done_at is null and x.body is not null
       and x.locked_by is not null and x.locked_until > now() and o.code ~ '^LV-[0-9A-F]{8}$'
       and exists (select 1 from brands b where b.id = p_brand and b.store_key is not null)
  loop
    v_sid := suppression_enqueue(p_brand, 'pedido', v_flight.code, null, 0);
    update store_suppressions set next_at = greatest(next_at, v_flight.locked_until + interval '30 seconds') where id = v_sid;
  end loop;
  -- A18-01: también se quita el arriendo: el ciclo que lo tenía ya no puede guardar el cuerpo ni pasar la barrera de envío.
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null, locked_by = null
   where order_id = any(coalesce(v_ids, '{}'));
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, store_guide = null, store_tracking_url = null, suppressed_at = now(), updated_at = now(),
         store_state = case when store_state in ('pendiente_envio','config') then 'por_revisar' else store_state end,
         store_error = case when store_state in ('pendiente_envio','config') then 'Datos suprimidos antes de enviar' else store_error end
   where id = any(coalesce(v_ids, '{}'));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from chat_messages where brand_id = p_brand and right(phone, 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  if v_emails is not null then
    delete from chat_messages where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n; -- P-29: también se cuentan los mensajes del chat por correo
    delete from leads where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  return n_orders + n_leads;
end $$;

-- A19-04: la supresión por correo informa todos los pedidos que suprimió. Resto igual que en la migración 20.
create or replace function suppress_email(p_brand uuid, p_email text)
returns jsonb language plpgsql set search_path = public as $$
declare v_email text := lower(btrim(coalesce(p_email, ''))); v_codes text[]; c text; n integer := 0; m integer; v_id uuid; v_orders integer;
begin
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]{1,64}@[^@[:space:]]{1,190}\.[^@[:space:]]{2,63}$' then
    raise exception 'correo no válido' using errcode = '22023';
  end if;
  perform 1 from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  select array_agg(code) into v_codes from orders where brand_id = p_brand and suppressed_at is null and lower(correo) = v_email;
  -- A19-04: «pedidos» son todos los que esta solicitud suprime: los del correo y los del mismo celular (suppress_subject).
  select count(*) into v_orders from orders
   where brand_id = p_brand and suppressed_at is null
     and (lower(correo) = v_email or right(telefono, 10) in (
       select right(telefono, 10) from orders where brand_id = p_brand and suppressed_at is null and lower(correo) = v_email));
  foreach c in array coalesce(v_codes, '{}') loop
    n := n + (suppress_direct(p_brand, c, null) ->> 'registros')::integer; -- incluye el reenvío por pedido si está integrada
  end loop;
  delete from leads where brand_id = p_brand and lower(email) = v_email;
  get diagnostics m = row_count; n := n + m;
  delete from chat_messages where brand_id = p_brand and lower(email) = v_email;
  get diagnostics m = row_count; n := n + m;
  insert into store_suppressions (brand_id, kind, local_records, state)
  values (p_brand, 'correo', n, 'local')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'registros', n, 'pedidos', v_orders);
end $$;

-- ===== 20261012000023_a020.sql =====
-- A-020 sobre supresiones, códigos de pedido y reintentos. Revertir: 20261012000023_a020.down.sql.
-- A20-02: si la tienda pide suprimir un pedido, Live suprime a todo el titular (mismo celular, suppress_subject) y le
--         reenvía los OTROS pedidos que suprimió (el que ella pidió no): lo que Live suprime es lo que la tienda recibe.
create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_digits text; v_holder text; v_more text[]; c text; n integer;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  -- A18-02: el titular con la forma que Live emite, ANTES de gastar la firma.
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_digits := regexp_replace(p_phone, '\D', '', 'g');
    if v_digits !~ '^(57)?3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  if p_order_code is not null then
    select right(telefono, 10) into v_holder from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
    if v_holder is not null then
      select array_agg(code order by code) into v_more from orders
       where brand_id = p_brand and suppressed_at is null and code <> p_order_code and right(telefono, 10) = v_holder
         and code ~ '^LV-[0-9A-F]{8}$';
    end if;
  end if;
  n := suppress_subject(p_brand, p_order_code, case when p_phone is null then null else right(v_digits, 10) end);
  if exists (select 1 from brands where id = p_brand and store_key is not null) then
    foreach c in array coalesce(v_more, '{}') loop
      perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
    end loop;
  end if;
  return n;
end $$;

-- A20-03: el código del pedido tiene la forma que Live emite (LV- + 8 hexadecimales en mayúscula; /api/solicitudes lo genera así).
--         Así todo pedido suprimido se puede reenviar a la tienda (store_suppressions y la tienda exigen esa forma).
-- A21-02: si hay pedidos viejos fuera de formato, la migración se DETIENE y lo dice: una restricción «not valid» dejaría esas
--         filas sin poder actualizarse (ni suprimirse). Corregirlos es una decisión aparte: la tienda conoce esos códigos.
do $$
declare n integer;
begin
  select count(*) into n from orders where code !~ '^LV-[0-9A-F]{8}$';
  if n > 0 then
    raise exception 'hay % pedido(s) con código fuera de formato (LV- + 8 hexadecimales en mayúscula): corríjalos antes de esta migración (A21-02)', n
      using errcode = '23514';
  end if;
end $$;
alter table orders drop constraint if exists orders_code_canonico;
alter table orders add constraint orders_code_canonico check (code ~ '^LV-[0-9A-F]{8}$');

-- A20-05: «Reintentar» del panel, en la base y con su reloj: si un ciclo tiene el arriendo vigente (el envío está en curso),
--         no se toca y responde false. Si no, reabre el envío (o lo crea) y deja el pedido «pendiente_envio», como antes.
create or replace function outbox_retry(p_order uuid)
returns boolean language plpgsql set search_path = public as $$
declare v_brand uuid; v_state text; v_supp timestamptz;
begin
  select brand_id, store_state, suppressed_at into v_brand, v_state, v_supp
    from orders where id = p_order and deleted_at is null for update;
  if not found or v_supp is not null or coalesce(v_state, '') not in ('sin_enviar', 'por_revisar', 'config', 'pendiente_envio') then
    return false;
  end if;
  update store_outbox set done_at = null, next_at = now(), attempts = 0, last_error = null, retry_from = now(), locked_until = null, locked_by = null
   where order_id = p_order and (locked_until is null or locked_until <= now());
  if not found then
    if exists (select 1 from store_outbox where order_id = p_order) then return false; end if; -- envío en curso: no se toca
    insert into store_outbox (order_id, brand_id, next_at, retry_from) values (p_order, v_brand, now(), now());
  end if;
  update orders set store_state = 'pendiente_envio', store_error = null, updated_at = now() where id = p_order;
  return true;
end $$;

revoke execute on function outbox_retry(uuid) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function outbox_retry(uuid) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function outbox_retry(uuid) to service_role;
  end if;
end $$;

-- ===== 20261012000024_a021.sql =====
-- A-021 sobre supresiones. Revertir: 20261012000024_a021.down.sql.
-- A21-01: los otros pedidos que se reenvían a la tienda son los que ESTA llamada suprimió de verdad (suppressed_at = now(),
--         la hora de la transacción), y se buscan DESPUÉS de suprimir. Así, si otro pedido del mismo titular entra mientras
--         tanto y queda suprimido, también se le avisa a la tienda. Antes se enumeraban antes de suprimir (A18-04, A20-02).
create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_digits text; c text; n integer;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  -- A18-02: el titular con la forma que Live emite, ANTES de gastar la firma.
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_digits := regexp_replace(p_phone, '\D', '', 'g');
    if v_digits !~ '^(57)?3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  n := suppress_subject(p_brand, p_order_code, case when p_phone is null then null else right(v_digits, 10) end);
  -- A20-02 + A21-01: por pedido, los OTROS pedidos que esta llamada suprimió se le reenvían (el que ella pidió, no).
  if p_order_code is not null and exists (select 1 from brands where id = p_brand and store_key is not null) then
    for c in select code from orders
              where brand_id = p_brand and suppressed_at = now() and code <> p_order_code and code ~ '^LV-[0-9A-F]{8}$'
              order by code loop
      perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
    end loop;
  end if;
  return n;
end $$;

create or replace function suppress_direct(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_integrated boolean; v_kind text; v_id uuid; n integer; c text;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if;
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10);
    if v_phone !~ '^3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  select store_key is not null into v_integrated from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  v_kind := case when p_order_code is not null then 'pedido' else 'whatsapp' end;
  n := suppress_subject(p_brand, p_order_code, v_phone);
  if v_integrated then
    v_id := suppression_enqueue(p_brand, v_kind, p_order_code, v_phone, n);
    -- A18-04 + A21-01: por pedido, los OTROS pedidos que esta llamada suprimió (mismo celular) se reenvían uno por uno.
    if v_kind = 'pedido' then
      for c in select code from orders
                where brand_id = p_brand and suppressed_at = now() and code <> p_order_code and code ~ '^LV-[0-9A-F]{8}$'
                order by code loop
        perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
      end loop;
    end if;
  else
    insert into store_suppressions (brand_id, kind, local_records, state) values (p_brand, v_kind, n, 'local') returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'registros', n, 'reenvio', v_integrated);
end $$;

-- ===== 20261012000025_a022.sql =====
-- A-022-01: el marcador de una llamada es el conjunto que suprimió esa llamada, no now() (constante por transacción).
-- Revertir: 20261012000025_a022.down.sql.
create or replace function suppress_subject_affected(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_ids uuid[]; v_emails text[]; n_orders integer; n_leads integer := 0; n integer; v_flight record; v_sid uuid; v_codes text[];
begin
  if p_order_code is null and p_phone is null then raise exception 'falta titular' using errcode = '22023'; end if;
  if p_phone is not null then v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10); end if;
  if v_phone is null then
    select right(telefono, 10) into v_phone from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
  end if;
  select array_agg(id), array_agg(distinct code order by code), array_agg(distinct lower(correo)) filter (where correo is not null) into v_ids, v_codes, v_emails
    from orders
   where brand_id = p_brand and suppressed_at is null
     and ((p_order_code is not null and code = p_order_code) or (v_phone is not null and right(telefono, 10) = v_phone));
  -- A19-03: envíos en curso (arriendo vigente con el cuerpo ya congelado): su POST puede llegar a la tienda. Se programa el
  -- reenvío de la supresión de ESE pedido para cuando venza el arriendo (+30 s): la tienda la recibe después del pedido.
  for v_flight in
    select o.code, x.locked_until from store_outbox x join orders o on o.id = x.order_id
     where x.order_id = any(coalesce(v_ids, '{}')) and x.done_at is null and x.body is not null
       and x.locked_by is not null and x.locked_until > now() and o.code ~ '^LV-[0-9A-F]{8}$'
       and exists (select 1 from brands b where b.id = p_brand and b.store_key is not null)
  loop
    v_sid := suppression_enqueue(p_brand, 'pedido', v_flight.code, null, 0);
    update store_suppressions set next_at = greatest(next_at, v_flight.locked_until + interval '30 seconds') where id = v_sid;
  end loop;
  -- A18-01: también se quita el arriendo: el ciclo que lo tenía ya no puede guardar el cuerpo ni pasar la barrera de envío.
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null, locked_by = null
   where order_id = any(coalesce(v_ids, '{}'));
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, store_guide = null, store_tracking_url = null, suppressed_at = now(), updated_at = now(),
         store_state = case when store_state in ('pendiente_envio','config') then 'por_revisar' else store_state end,
         store_error = case when store_state in ('pendiente_envio','config') then 'Datos suprimidos antes de enviar' else store_error end
   where id = any(coalesce(v_ids, '{}'));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from chat_messages where brand_id = p_brand and right(phone, 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  if v_emails is not null then
    delete from chat_messages where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n; -- P-29: también se cuentan los mensajes del chat por correo
    delete from leads where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  return jsonb_build_object('registros', n_orders + n_leads, 'pedidos', coalesce(v_codes, '{}'));
end $$;

create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
begin
  return (suppress_subject_affected(p_brand, p_order_code, p_phone)->>'registros')::integer;
end $$;

create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_digits text; c text; n integer; r jsonb;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  -- A18-02: el titular con la forma que Live emite, ANTES de gastar la firma.
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_digits := regexp_replace(p_phone, '\D', '', 'g');
    if v_digits !~ '^(57)?3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  r := suppress_subject_affected(p_brand, p_order_code, case when p_phone is null then null else right(v_digits, 10) end);
  n := (r->>'registros')::integer;
  -- A20-02 + A21-01: por pedido, los OTROS pedidos que esta llamada suprimió se le reenvían (el que ella pidió, no).
  if p_order_code is not null and exists (select 1 from brands where id = p_brand and store_key is not null) then
    for c in select value from jsonb_array_elements_text(r->'pedidos') value where value <> p_order_code loop
      perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
    end loop;
  end if;
  return n;
end $$;

create or replace function suppress_direct(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_integrated boolean; v_kind text; v_id uuid; n integer; c text; r jsonb;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if;
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10);
    if v_phone !~ '^3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  select store_key is not null into v_integrated from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  v_kind := case when p_order_code is not null then 'pedido' else 'whatsapp' end;
  r := suppress_subject_affected(p_brand, p_order_code, v_phone);
  n := (r->>'registros')::integer;
  if v_integrated then
    v_id := suppression_enqueue(p_brand, v_kind, p_order_code, v_phone, n);
    -- A18-04 + A21-01: por pedido, los OTROS pedidos que esta llamada suprimió (mismo celular) se reenvían uno por uno.
    if v_kind = 'pedido' then
      for c in select value from jsonb_array_elements_text(r->'pedidos') value where value <> p_order_code loop
        perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
      end loop;
    end if;
  else
    insert into store_suppressions (brand_id, kind, local_records, state) values (p_brand, v_kind, n, 'local') returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'registros', n, 'reenvio', v_integrated);
end $$;


notify pgrst, 'reload schema';
commit;
