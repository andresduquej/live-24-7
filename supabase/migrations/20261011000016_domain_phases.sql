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
