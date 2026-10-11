-- Métricas por campaña para el panel (REQUISITOS: medición mínima).
-- 'watch' = segundos realmente reproducidos desde el último envío (1–60), para calcular minutos vistos.
alter table events drop constraint if exists events_type_check;
alter table events add constraint events_type_check
  check (type in ('view','play','ended','replay','store_click','form_submit','wa_click','watch'));
alter table events add constraint events_watch_seconds
  check (type <> 'watch' or at_second between 1 and 60);

-- Sesiones únicas por paso del embudo; minutos = suma de 'watch'; pedidos = tabla orders (fuente de verdad).
create or replace function campaign_metrics(p_since timestamptz)
returns table (
  campaign_id uuid, slug text, internal_name text, brand text, status text,
  visitas bigint, reproducciones bigint, minutos numeric, finalizaron bigint,
  clic_tienda bigint, formularios bigint, clic_whatsapp bigint, pedidos bigint
)
language sql stable set search_path = public as $$
  with ev as (
    select e.campaign_id,
           -- Visita = sesión con cualquier evento (si se pierde el 'view', la sesión igual cuenta).
           count(distinct e.session_id)                                       as visitas,
           count(distinct e.session_id) filter (where e.type = 'play')        as reproducciones,
           round(coalesce(sum(e.at_second) filter (where e.type = 'watch'), 0) / 60.0, 1) as minutos,
           count(distinct e.session_id) filter (where e.type = 'ended')       as finalizaron,
           count(distinct e.session_id) filter (where e.type = 'store_click') as clic_tienda,
           count(distinct e.session_id) filter (where e.type = 'form_submit') as formularios,
           count(distinct e.session_id) filter (where e.type = 'wa_click')    as clic_whatsapp
      from events e where e.created_at >= p_since group by e.campaign_id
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
