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
