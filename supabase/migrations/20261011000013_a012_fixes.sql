-- Correcciones de la auditoría A-012 (checkout).
--  A12-02  Upsell: la decisión (aceptar o rechazar) es una sola. «No, gracias» la fija (order_upsell_decline) y después
--          ya no se puede aceptar con el mismo permiso; tampoco si la conversión ya salió (capi_sent_at).
--          La ventana se guarda en el pedido al crearlo (upsell_until), no se recalcula con la campaña actual.

alter table orders add column if not exists upsell_until timestamptz;
alter table orders add column if not exists upsell_decided_at timestamptz;

create or replace function order_add_upsell(p_order uuid, p_name text, p_cop integer, p_window_seconds integer)
returns integer language plpgsql set search_path = public as $$
declare v_total integer;
begin
  if p_cop <= 0 or p_window_seconds < 1 then raise exception 'parámetros inválidos' using errcode = '22023'; end if;
  update orders set upsell_name = p_name, upsell_cop = p_cop, total_cop = total_cop + p_cop, upsell_decided_at = now()
   where id = p_order and upsell_cop = 0 and status = 'capturado' and deleted_at is null and suppressed_at is null
     and upsell_decided_at is null and capi_sent_at is null
     and coalesce(upsell_until, created_at + make_interval(secs => p_window_seconds)) > now()
     and not exists (select 1 from store_outbox s where s.order_id = p_order
                      and (s.body is not null or s.done_at is not null or (s.locked_until is not null and s.locked_until > now())))
  returning total_cop into v_total;
  return v_total;
end $$;

-- «No, gracias»: fija la decisión. Devuelve true si la registró ahora.
create or replace function order_upsell_decline(p_order uuid)
returns boolean language sql set search_path = public as $$
  update orders set upsell_decided_at = now() where id = p_order and upsell_decided_at is null returning true;
$$;

revoke execute on function order_upsell_decline(uuid) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function order_upsell_decline(uuid) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function order_upsell_decline(uuid) to service_role;
  end if;
end $$;
