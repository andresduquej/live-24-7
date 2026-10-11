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
  poster_url         text check (poster_url ~ '^https://'),
  start_seconds      integer not null default 0 check (start_seconds >= 0),
  show_form          boolean not null default true,
  show_whatsapp      boolean not null default true,
  status             text not null default 'draft' check (status in ('draft','published','paused')),
  video_delete_after date,                        -- D-18: conservar 6 meses
  created_at         timestamptz not null default now(),
  check (mux_playback_id is not null or video_src is not null)
);

create table scheduled_comments (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references campaigns(id) on delete cascade,
  at_second    integer not null check (at_second >= 0),
  display_name text not null check (length(display_name) between 1 and 40),
  body         text not null check (length(body) between 1 and 200)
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
  correo        text check (correo is null or length(correo) <= 120),
  status        text not null default 'capturado'
                check (status in ('capturado','confirmado','despachado','entregado','rechazado','cancelado')),
  deleted_at    timestamptz,                       -- borrado lógico
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on orders (brand_id, created_at desc);
create index on orders (created_at desc);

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

alter table brands             enable row level security;
alter table products           enable row level security;
alter table campaigns          enable row level security;
alter table scheduled_comments enable row level security;
alter table orders             enable row level security;
alter table submit_attempts    enable row level security;
alter table events             enable row level security;
