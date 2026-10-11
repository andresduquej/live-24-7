-- Correcciones de la auditoría A-010 a la integración con la tienda (migración 9).
--  A10-01/02/10  La supresión cierra el envío pendiente, borra el cuerpo guardado, la guía y el rastreo, y también
--                los contactos «Avísame» por correo.
--  A10-03        No se puede agregar el upsell si el pedido ya salió (cuerpo congelado) o está saliendo (arriendo).
--  A10-04        Arriendo con dueño (locked_by): solo quien tomó el envío lo cierra.
--  A10-05        «Reintentar» reinicia el plazo de 72 h (retry_from).
--  A10-11        Firma + supresión en una sola transacción (si falla, la firma no queda gastada).
--  A10-12        Al reaplicar tras un down, se recrean los envíos pendientes que quedaron sin fila.

alter table store_outbox add column if not exists locked_by uuid;
alter table store_outbox add column if not exists retry_from timestamptz;

drop function if exists outbox_claim(integer, integer);
create or replace function outbox_claim(p_limit integer, p_lease_seconds integer, p_owner uuid)
returns setof store_outbox language sql set search_path = public as $$
  update store_outbox o set locked_until = now() + make_interval(secs => p_lease_seconds), locked_by = p_owner
   where o.order_id in (
     select order_id from store_outbox
      where done_at is null and next_at <= now() and (locked_until is null or locked_until < now())
      order by next_at limit least(greatest(p_limit, 1), 50)
      for update skip locked)
  returning o.*;
$$;

-- Upsell: solo mientras el pedido no haya salido ni esté saliendo hacia la tienda (atómico).
create or replace function order_add_upsell(p_order uuid, p_name text, p_cop integer, p_window_seconds integer)
returns integer language plpgsql set search_path = public as $$
declare v_total integer;
begin
  if p_cop <= 0 or p_window_seconds < 1 then raise exception 'parámetros inválidos' using errcode = '22023'; end if;
  update orders set upsell_name = p_name, upsell_cop = p_cop, total_cop = total_cop + p_cop
   where id = p_order and upsell_cop = 0 and status = 'capturado' and deleted_at is null and suppressed_at is null
     and created_at > now() - make_interval(secs => p_window_seconds)
     and not exists (select 1 from store_outbox s where s.order_id = p_order
                      and (s.body is not null or s.done_at is not null or (s.locked_until is not null and s.locked_until > now())))
  returning total_cop into v_total;
  return v_total;
end $$;

create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_phone text; v_ids uuid[]; v_emails text[]; n_orders integer; n_leads integer := 0; n integer;
begin
  if p_order_code is null and p_phone is null then raise exception 'falta titular' using errcode = '22023'; end if;
  if p_phone is not null then v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10); end if;
  if v_phone is null then
    select right(telefono, 10) into v_phone from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
  end if;
  select array_agg(id), array_agg(distinct lower(correo)) filter (where correo is not null) into v_ids, v_emails
    from orders
   where brand_id = p_brand and suppressed_at is null
     and ((p_order_code is not null and code = p_order_code) or (v_phone is not null and right(telefono, 10) = v_phone));
  -- El envío pendiente no sale con datos reales ni ficticios (A10-01/02); el cuerpo guardado se borra.
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null
   where order_id = any(coalesce(v_ids, '{}'));
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, store_guide = null, store_tracking_url = null, suppressed_at = now(), updated_at = now(),
         store_state = case when store_state in ('pendiente_envio','config') then 'por_revisar' else store_state end,
         store_error = case when store_state in ('pendiente_envio','config') then 'Datos suprimidos antes de enviar' else store_error end
   where id = any(coalesce(v_ids, '{}'));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  if v_emails is not null then
    delete from leads where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  return n_orders + n_leads;
end $$;

-- Firma de un solo uso + supresión en la misma transacción (A10-11). null = firma repetida.
create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
begin
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  return suppress_subject(p_brand, p_order_code, p_phone);
end $$;

-- Pedidos de marcas integradas que quedaron sin fila de envío (p. ej. tras un down/up de la migración 9).
insert into store_outbox (order_id, brand_id, next_at)
  select id, brand_id, now() from orders
   where store_state in ('pendiente_envio','config') and suppressed_at is null and deleted_at is null
  on conflict (order_id) do nothing;

revoke execute on function outbox_claim(integer, integer, uuid), order_add_upsell(uuid, text, integer, integer),
  suppress_subject(uuid, text, text), suppress_signed(text, integer, uuid, text, text) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function outbox_claim(integer,integer,uuid), suppress_signed(text,integer,uuid,text,text) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function outbox_claim(integer,integer,uuid), order_add_upsell(uuid,text,integer,integer),
      suppress_subject(uuid,text,text), suppress_signed(text,integer,uuid,text,text) to service_role;
  end if;
end $$;
