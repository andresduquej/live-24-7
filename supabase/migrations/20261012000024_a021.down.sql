-- Revierte 20261012000024_a021.

-- suppress_signed vuelve a la versión de la migración 23.
create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_digits text; v_holder text; v_more text[]; c text; n integer;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  -- A18-02: el titular con la forma que Live emite, ANTES de gastar la firma.
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_digits := regexp_replace(p_phone, '\D', '', 'g');
    if v_digits !~ '^(57)?3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  if p_order_code is not null then
    select right(telefono, 10) into v_holder from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
    if v_holder is not null then
      select array_agg(code order by code) into v_more from orders
       where brand_id = p_brand and suppressed_at is null and code <> p_order_code and right(telefono, 10) = v_holder
         and code ~ '^LV-[0-9A-F]{8}$';
    end if;
  end if;
  n := suppress_subject(p_brand, p_order_code, case when p_phone is null then null else right(v_digits, 10) end);
  if exists (select 1 from brands where id = p_brand and store_key is not null) then
    foreach c in array coalesce(v_more, '{}') loop
      perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
    end loop;
  end if;
  return n;
end $$;

-- suppress_direct vuelve a la versión de la migración 21.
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
