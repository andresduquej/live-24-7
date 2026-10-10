-- Live 24-7 · Esquema inicial del piloto (propuesta, NO aplicada)
-- Principio: RLS activado en todas las tablas y SIN políticas públicas.
-- El navegador no lee ni escribe directo; todo pasa por el servidor con la secret key.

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
  id               uuid primary key default gen_random_uuid(),
  brand_id         uuid not null references brands(id) on delete restrict,
  product_id       uuid not null references products(id) on delete restrict,
  slug             text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  internal_name    text not null,
  mux_playback_id  text,
  start_seconds    integer not null default 0 check (start_seconds >= 0),
  show_form        boolean not null default true,
  show_whatsapp    boolean not null default true,
  status           text not null default 'draft' check (status in ('draft','published','paused')),
  video_delete_after date,                       -- D-18: conservar 6 meses
  created_at       timestamptz not null default now()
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
  code          text not null unique,
  campaign_id   uuid not null references campaigns(id) on delete restrict,
  brand_id      uuid not null references brands(id) on delete restrict,
  product_name  text not null,
  price_cop     integer not null,
  payment       text not null default 'contra_entrega' check (payment in ('contra_entrega')),
  nombres       text not null,
  telefono      text not null,
  departamento  text not null,
  municipio     text not null,
  direccion     text not null,
  complemento   text not null default '',
  correo        text,
  status        text not null default 'capturado'
                check (status in ('capturado','confirmado','despachado','entregado','rechazado','cancelado')),
  created_at    timestamptz not null default now()
);
create index on orders (brand_id, created_at desc);

-- Límite de envíos persistente (reemplaza el de memoria).
create table submit_attempts (
  ip_hash     text not null,
  created_at  timestamptz not null default now()
);
create index on submit_attempts (ip_hash, created_at);

alter table brands             enable row level security;
alter table products           enable row level security;
alter table campaigns          enable row level security;
alter table scheduled_comments enable row level security;
alter table orders             enable row level security;
alter table submit_attempts    enable row level security;
