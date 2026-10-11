-- Métricas por campaña para el panel (REQUISITOS: medición mínima).
-- 'watch' = segundos realmente reproducidos desde el último envío (1–60), para calcular minutos vistos.
-- Idempotente (A-005 M-03): se puede ejecutar dos veces. Restricciones NOT VALID + VALIDATE para
-- no bloquear escrituras en events mientras se revisan las filas existentes.
alter table events drop constraint if exists events_type_check;
alter table events add constraint events_type_check
  check (type in ('view','play','ended','replay','store_click','form_submit','wa_click','watch')) not valid;
alter table events validate constraint events_type_check;
alter table events drop constraint if exists events_watch_seconds;
alter table events add constraint events_watch_seconds
  check (type <> 'watch' or at_second between 1 and 60) not valid;
alter table events validate constraint events_watch_seconds;

-- Índice por fecha que cubre la consulta (A-005 M-02): el panel filtra solo por periodo.
create index if not exists events_created_cover on events (created_at) include (campaign_id, session_id, type, at_second);

-- Sesiones únicas por paso del embudo; pedidos = tabla orders (fuente de verdad).
-- Minutos (A-005 M-01): solo sesiones con 'play' y, por sesión, nunca más que el tiempo real
-- transcurrido entre su primer y último evento + 60 s. Inflarlos exige esperar en tiempo real.
create or replace function campaign_metrics(p_since timestamptz)
returns table (
  campaign_id uuid, slug text, internal_name text, brand text, status text,
  visitas bigint, reproducciones bigint, minutos numeric, finalizaron bigint,
  clic_tienda bigint, formularios bigint, clic_whatsapp bigint, pedidos bigint
)
language sql stable set search_path = public as $$
  with s as (
    select e.campaign_id, e.session_id,
           bool_or(e.type = 'view')        as v,
           bool_or(e.type = 'play')        as p,
           bool_or(e.type = 'ended')       as f,
           bool_or(e.type = 'store_click') as t,
           bool_or(e.type = 'form_submit') as fo,
           bool_or(e.type = 'wa_click')    as w,
           least(coalesce(sum(e.at_second) filter (where e.type = 'watch'), 0),
                 extract(epoch from max(e.created_at) - min(e.created_at)) + 60) as seg
      from events e where e.created_at >= p_since
     group by e.campaign_id, e.session_id
  ), ev as (
    select campaign_id,
           count(*)                                                as visitas,  -- sesión con cualquier evento
           count(*) filter (where p)                               as reproducciones,
           round(coalesce(sum(seg) filter (where p), 0) / 60.0, 1) as minutos,
           count(*) filter (where f)                               as finalizaron,
           count(*) filter (where t)                               as clic_tienda,
           count(*) filter (where fo)                              as formularios,
           count(*) filter (where w)                               as clic_whatsapp
      from s where v group by campaign_id   -- solo sesiones que abrieron ESTA campaña (A-006 A6-04)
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
