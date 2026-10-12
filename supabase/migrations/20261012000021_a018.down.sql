-- Revierte 20261012000021_a018: vuelven las versiones de las migraciones 19 y 20.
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
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null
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

create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  return suppress_subject(p_brand, p_order_code, p_phone);
end $$;

create or replace function suppress_direct(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_integrated boolean; v_kind text; v_id uuid; n integer;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if;
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10);
    if v_phone !~ '^3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  select store_key is not null into v_integrated from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  v_kind := case when p_order_code is not null then 'pedido' else 'whatsapp' end;
  n := suppress_subject(p_brand, p_order_code, v_phone);
  if v_integrated then
    insert into store_suppressions (brand_id, kind, pedido_live, whatsapp, local_records, state)
    values (p_brand, v_kind, p_order_code, v_phone, n, 'pendiente')
    on conflict (brand_id, kind, (coalesce(pedido_live, whatsapp))) where state in ('pendiente', 'fallido') do nothing
    returning id into v_id;
    if v_id is null then
      -- A17-05: ya hay una del mismo titular con el dato guardado: se suma y, si había fallado, se reabre con 72 h nuevas.
      update store_suppressions set local_records = local_records + n, state = 'pendiente',
             next_at = case when state = 'fallido' then now() else next_at end,
             retry_from = case when state = 'fallido' then now() else retry_from end,
             last_error = case when state = 'fallido' then null else last_error end
       where brand_id = p_brand and kind = v_kind and coalesce(pedido_live, whatsapp) = coalesce(p_order_code, v_phone)
         and state in ('pendiente', 'fallido')
      returning id into v_id;
    end if;
  else
    insert into store_suppressions (brand_id, kind, local_records, state) values (p_brand, v_kind, n, 'local') returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'registros', n, 'reenvio', v_integrated);
end $$;

drop function if exists suppression_enqueue(uuid, text, text, text, integer);
