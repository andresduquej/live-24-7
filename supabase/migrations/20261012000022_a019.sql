-- A-019 sobre el envío de pedidos y las supresiones. Revertir: 20261012000022_a019.down.sql.
-- A19-01: la barrera previa al envío y el congelado del cuerpo se deciden EN LA BASE (con su reloj): solo si el envío sigue
--         abierto, es de este ciclo y el arriendo no venció. La barrera además renueva el arriendo para la duración del envío,
--         así ningún otro ciclo lo toma mientras viaja.
create or replace function outbox_freeze(p_order uuid, p_owner uuid, p_body jsonb)
returns jsonb language plpgsql set search_path = public as $$
declare v jsonb;
begin
  update store_outbox set body = coalesce(body, p_body)
   where order_id = p_order and locked_by = p_owner and done_at is null and locked_until > now()
  returning body into v;
  return v; -- null: ya no es de este ciclo, venció o lo cerró una supresión
end $$;

create or replace function outbox_fence(p_order uuid, p_owner uuid, p_lease_seconds integer)
returns boolean language plpgsql set search_path = public as $$
begin
  update store_outbox set locked_until = now() + make_interval(secs => greatest(coalesce(p_lease_seconds, 300), 30))
   where order_id = p_order and locked_by = p_owner and done_at is null and locked_until > now();
  return found;
end $$;

revoke execute on function outbox_freeze(uuid, uuid, jsonb) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function outbox_freeze(uuid,uuid,jsonb) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function outbox_freeze(uuid,uuid,jsonb) to service_role;
  end if;
end $$;
revoke execute on function outbox_fence(uuid, uuid, integer) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function outbox_fence(uuid,uuid,integer) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function outbox_fence(uuid,uuid,integer) to service_role;
  end if;
end $$;

-- A19-02: un pedido suprimido no recupera datos personales: ninguna escritura posterior (por ejemplo, la consulta de
--         estados a la tienda) puede volver a poner nombre, teléfono, dirección, correo, guía o rastreo, ni quitar la marca.
create or replace function orders_keep_suppressed()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.suppressed_at is not null then
    new.suppressed_at := old.suppressed_at;
    new.nombres := old.nombres; new.telefono := old.telefono; new.direccion := old.direccion;
    new.complemento := old.complemento; new.correo := old.correo;
    new.store_guide := null; new.store_tracking_url := null;
  end if;
  return new;
end $$;
drop trigger if exists orders_keep_suppressed on orders;
create trigger orders_keep_suppressed before update on orders for each row execute function orders_keep_suppressed();

-- A19-03: si al suprimir había un envío en curso, la tienda recibe la supresión de ese pedido después del pedido
--         (pedida a Live o por la propia tienda). Resto igual que en la migración 21.
create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_phone text; v_ids uuid[]; v_emails text[]; n_orders integer; n_leads integer := 0; n integer; v_flight record; v_sid uuid;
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
  return n_orders + n_leads;
end $$;

-- A19-04: la supresión por correo informa todos los pedidos que suprimió. Resto igual que en la migración 20.
create or replace function suppress_email(p_brand uuid, p_email text)
returns jsonb language plpgsql set search_path = public as $$
declare v_email text := lower(btrim(coalesce(p_email, ''))); v_codes text[]; c text; n integer := 0; m integer; v_id uuid; v_orders integer;
begin
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]{1,64}@[^@[:space:]]{1,190}\.[^@[:space:]]{2,63}$' then
    raise exception 'correo no válido' using errcode = '22023';
  end if;
  perform 1 from brands where id = p_brand;
  if not found then raise exception 'marca' using errcode = '22023'; end if;
  select array_agg(code) into v_codes from orders where brand_id = p_brand and suppressed_at is null and lower(correo) = v_email;
  -- A19-04: «pedidos» son todos los que esta solicitud suprime: los del correo y los del mismo celular (suppress_subject).
  select count(*) into v_orders from orders
   where brand_id = p_brand and suppressed_at is null
     and (lower(correo) = v_email or right(telefono, 10) in (
       select right(telefono, 10) from orders where brand_id = p_brand and suppressed_at is null and lower(correo) = v_email));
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
  return jsonb_build_object('id', v_id, 'registros', n, 'pedidos', v_orders);
end $$;
