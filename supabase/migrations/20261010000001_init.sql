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
