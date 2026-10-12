-- Reversión: vuelve a la unicidad de cualquier dominio registrado (migración 15). Si dos marcas tienen el mismo
-- dominio pendiente, se quita el de la que no lo verificó (o el más reciente) antes de recrear el índice.
alter table brands drop constraint if exists brands_live_domain_phase_check;
-- Desempate determinista (A15): se queda el verificado; si no, el más antiguo; a igual fecha, el id menor.
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'brands' and column_name = 'live_domain_set_at') then
    execute $q$
      update brands b set live_domain = null, live_domain_token = null, live_domain_verified_at = null
        from (select id, row_number() over (partition by live_domain
                       order by (live_domain_verified_at is null), live_domain_set_at nulls last, id) as n
                from brands where live_domain is not null) d
       where b.id = d.id and d.n > 1$q$;
  end if;
end $$;
drop index if exists brands_live_domain_verified_key;
create unique index if not exists brands_live_domain_key on brands (live_domain) where live_domain is not null;
alter table brands drop column if exists live_domain_fail_at, drop column if exists live_domain_active_at, drop column if exists live_domain_set_at;
