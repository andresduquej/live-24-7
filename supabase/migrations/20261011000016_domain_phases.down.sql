-- Reversión: vuelve a la unicidad de cualquier dominio registrado (migración 15). Si dos marcas tienen el mismo
-- dominio pendiente, se quita el de la que no lo verificó (o el más reciente) antes de recrear el índice.
alter table brands drop constraint if exists brands_live_domain_phase_check;
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'brands' and column_name = 'live_domain_set_at') then
    execute $q$update brands b set live_domain = null, live_domain_token = null, live_domain_verified_at = null
 where b.live_domain is not null and exists (
   select 1 from brands o where o.live_domain = b.live_domain and o.id <> b.id
      and (o.live_domain_verified_at is not null and b.live_domain_verified_at is null
           or (o.live_domain_verified_at is null) = (b.live_domain_verified_at is null) and o.live_domain_set_at < b.live_domain_set_at))$q$;
  end if;
end $$;
drop index if exists brands_live_domain_verified_key;
create unique index if not exists brands_live_domain_key on brands (live_domain) where live_domain is not null;
alter table brands drop column if exists live_domain_fail_at, drop column if exists live_domain_active_at, drop column if exists live_domain_set_at;
