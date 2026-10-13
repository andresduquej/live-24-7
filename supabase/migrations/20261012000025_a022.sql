-- A-022-01: el marcador de una llamada es el conjunto que suprimió esa llamada, no now() (constante por transacción).
-- Revertir: 20261012000025_a022.down.sql.
create or replace function suppress_subject_affected(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_ids uuid[]; v_emails text[]; n_orders integer; n_leads integer := 0; n integer; v_flight record; v_sid uuid; v_codes text[];
begin
  if p_order_code is null and p_phone is null then raise exception 'falta titular' using errcode = '22023'; end if;
  if p_phone is not null then v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10); end if;
  if v_phone is null then
    select right(telefono, 10) into v_phone from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
  end if;
  select array_agg(id), array_agg(distinct code order by code), array_agg(distinct lower(correo)) filter (where correo is not null) into v_ids, v_codes, v_emails
    from orders
   where brand_id = p_brand and suppressed_at is null
     and ((p_order_code is not null and code = p_order_code) or (v_phone is not null and right(telefono, 10) = v_phone));
  -- A19-03: envíos en curso (arriendo vigente con el cuerpo ya congelado): su POST puede llegar a la tienda. Se programa el
  -- reenvío de la supresión de ESE pedido para cuando venza el arriendo (+30 s): la tienda la recibe después del pedido.
  for v_flight in
    select o.code, x.locked_until from store_outbox x join orders o on o.id = x.order_id
     where x.order_id = any(coalesce(v_ids, '{}')) and x.done_at is null and x.body is not null
       and x.locked_by is not null and x.locked_until > now() and o.code ~ '^LV-[0-9A-F]{8}$'
       and exists (select 1 from brands b where b.id = p_brand and b.store_key is not null)
  loop
    v_sid := suppression_enqueue(p_brand, 'pedido', v_flight.code, null, 0);
    update store_suppressions set next_at = greatest(next_at, v_flight.locked_until + interval '30 seconds') where id = v_sid;
  end loop;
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
  return jsonb_build_object('registros', n_orders + n_leads, 'pedidos', coalesce(v_codes, '{}'));
end $$;

revoke execute on function suppress_subject_affected(uuid, text, text) from public;
do $$
declare r record;
begin
  for r in select rolname from pg_roles where rolname not in ('postgres', 'service_role') loop
    execute format('revoke execute on function suppress_subject_affected(uuid,text,text) from %I', r.rolname);
  end loop;
end $$;
grant execute on function suppress_subject_affected(uuid, text, text) to service_role;

create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
begin
  return (suppress_subject_affected(p_brand, p_order_code, p_phone)->>'registros')::integer;
end $$;

create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_digits text; c text; n integer; r jsonb;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  -- A18-02: el titular con la forma que Live emite, ANTES de gastar la firma.
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_digits := regexp_replace(p_phone, '\D', '', 'g');
    if v_digits !~ '^(57)?3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  r := suppress_subject_affected(p_brand, p_order_code, case when p_phone is null then null else right(v_digits, 10) end);
  n := (r->>'registros')::integer;
  -- A20-02 + A21-01: por pedido, los OTROS pedidos que esta llamada suprimió se le reenvían (el que ella pidió, no).
  if p_order_code is not null and exists (select 1 from brands where id = p_brand and store_key is not null) then
    for c in select value from jsonb_array_elements_text(r->'pedidos') value where value <> p_order_code loop
      perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
    end loop;
  end if;
  return n;
end $$;

create or replace function suppress_direct(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_integrated boolean; v_kind text; v_id uuid; n integer; c text; r jsonb;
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
  r := suppress_subject_affected(p_brand, p_order_code, v_phone);
  n := (r->>'registros')::integer;
  if v_integrated then
    v_id := suppression_enqueue(p_brand, v_kind, p_order_code, v_phone, n);
    -- A18-04 + A21-01: por pedido, los OTROS pedidos que esta llamada suprimió (mismo celular) se reenvían uno por uno.
    if v_kind = 'pedido' then
      for c in select value from jsonb_array_elements_text(r->'pedidos') value where value <> p_order_code loop
        perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
      end loop;
    end if;
  else
    insert into store_suppressions (brand_id, kind, local_records, state) values (p_brand, v_kind, n, 'local') returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'registros', n, 'reenvio', v_integrated);
end $$;

