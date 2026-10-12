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
