-- A-018 sobre supresiones y envíos a la tienda. Revertir: 20261012000021_a018.down.sql.
-- A18-04: lo que Live suprime es lo que la tienda recibe: una supresión por pedido (o por correo, que llama a
--         suppress_direct por cada pedido) reenvía también los otros pedidos del mismo titular (mismo celular).
-- A18-02: suppress_signed exige el titular con la forma que Live emite (LV- + 8 hex, o celular 3XXXXXXXXX con o sin 57)
--         antes de gastar la firma.
-- A18-01: la supresión quita también el arriendo del envío (locked_by): el ciclo que ya había tomado el pedido no puede
--         volver a guardar el cuerpo con los datos ni pasar la barrera previa al envío (outboxStillMine).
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

create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_digits text;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  -- A18-02: el titular con la forma que Live emite, ANTES de gastar la firma.
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_digits := regexp_replace(p_phone, '\D', '', 'g');
    if v_digits !~ '^(57)?3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  return suppress_subject(p_brand, p_order_code, case when p_phone is null then null else right(v_digits, 10) end);
end $$;

create or replace function suppression_enqueue(p_brand uuid, p_kind text, p_order_code text, p_phone text, p_records integer)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  insert into store_suppressions (brand_id, kind, pedido_live, whatsapp, local_records, state)
  values (p_brand, p_kind, p_order_code, p_phone, greatest(p_records, 0), 'pendiente')
  on conflict (brand_id, kind, (coalesce(pedido_live, whatsapp))) where state in ('pendiente', 'fallido') do nothing
  returning id into v_id;
  if v_id is null then
    -- Ya hay una de la misma persona con el dato guardado (A17-05): se suma y, si había fallado, se reabre con 72 h
    -- nuevas y sin arriendo (A-018, comprobación sin hallazgo: defensa).
    update store_suppressions set local_records = local_records + greatest(p_records, 0), state = 'pendiente',
           next_at = case when state = 'fallido' then now() else next_at end,
           retry_from = case when state = 'fallido' then now() else retry_from end,
           last_error = case when state = 'fallido' then null else last_error end,
           locked_until = case when state = 'fallido' then null else locked_until end,
           locked_by = case when state = 'fallido' then null else locked_by end
     where brand_id = p_brand and kind = p_kind and coalesce(pedido_live, whatsapp) = coalesce(p_order_code, p_phone)
       and state in ('pendiente', 'fallido')
    returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function suppress_direct(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_integrated boolean; v_kind text; v_id uuid; n integer; v_holder text; v_more text[]; c text;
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
  if v_kind = 'pedido' then
    -- A18-04: suppress_subject suprime también los otros pedidos del mismo titular (mismo celular). Se anotan ANTES para
    -- reenviarlos uno por uno: lo que Live suprime es lo que la tienda recibe.
    select right(telefono, 10) into v_holder from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
    if v_holder is not null then
      select array_agg(code order by code) into v_more from orders
       where brand_id = p_brand and suppressed_at is null and code <> p_order_code and right(telefono, 10) = v_holder
         and code ~ '^LV-[0-9A-F]{8}$';
    end if;
  end if;
  n := suppress_subject(p_brand, p_order_code, v_phone);
  if v_integrated then
    v_id := suppression_enqueue(p_brand, v_kind, p_order_code, v_phone, n);
    foreach c in array coalesce(v_more, '{}') loop
      perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
    end loop;
  else
    insert into store_suppressions (brand_id, kind, local_records, state) values (p_brand, v_kind, n, 'local') returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'registros', n, 'reenvio', v_integrated);
end $$;

revoke execute on function suppression_enqueue(uuid, text, text, text, integer) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function suppression_enqueue(uuid,text,text,text,integer) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function suppression_enqueue(uuid,text,text,text,integer) to service_role;
  end if;
end $$;
