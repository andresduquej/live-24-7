-- Revierte 20261012000022_a019.
drop trigger if exists orders_keep_suppressed on orders;
drop function if exists orders_keep_suppressed();
drop function if exists outbox_fence(uuid, uuid, integer);
drop function if exists outbox_freeze(uuid, uuid, jsonb);

-- suppress_subject vuelve a la versión de la migración 21.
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
  -- A18-01: también se quita el arriendo: el ciclo que lo tenía ya no puede guardar el cuerpo ni pasar la barrera de envío.
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null, locked_by = null
   where order_id = any(coalesce(v_ids, '{}'));
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, store_guide = null, store_tracking_url = null, suppressed_at = now(), updated_at = now(),
         store_state = case when store_state in ('pendiente_envio','config') then 'por_revisar' else store_state end,
         store_error = case when store_state in ('pendiente_envio','config') then 'Datos suprimidos antes de enviar' else store_error end
   where id = any(coalesce(v_ids, '{}'));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from chat_messages where brand_id = p_brand and right(phone, 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  if v_emails is not null then
    delete from chat_messages where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n; -- P-29: también se cuentan los mensajes del chat por correo
    delete from leads where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  return n_orders + n_leads;
end $$;

-- suppress_email vuelve a la versión de la migración 20.
create or replace function suppress_email(p_brand uuid, p_email text)
returns jsonb language plpgsql set search_path = public as $$
declare v_email text := lower(btrim(coalesce(p_email, ''))); v_codes text[]; c text; n integer := 0; m integer; v_id uuid;
begin
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]{1,64}@[^@[:space:]]{1,190}\.[^@[:space:]]{2,63}$' then
    raise exception 'correo no válido' using errcode = '22023';
  end if;
  perform 1 from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  select array_agg(code) into v_codes from orders where brand_id = p_brand and suppressed_at is null and lower(correo) = v_email;
  foreach c in array coalesce(v_codes, '{}') loop
    n := n + (suppress_direct(p_brand, c, null) ->> 'registros')::integer; -- incluye el reenvío por pedido si está integrada
  end loop;
  delete from leads where brand_id = p_brand and lower(email) = v_email;
  get diagnostics m = row_count; n := n + m;
  delete from chat_messages where brand_id = p_brand and lower(email) = v_email;
  get diagnostics m = row_count; n := n + m;
  insert into store_suppressions (brand_id, kind, local_records, state)
  values (p_brand, 'correo', n, 'local')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'registros', n, 'pedidos', coalesce(array_length(v_codes, 1), 0));
end $$;
