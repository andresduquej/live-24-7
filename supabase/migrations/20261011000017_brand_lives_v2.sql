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
