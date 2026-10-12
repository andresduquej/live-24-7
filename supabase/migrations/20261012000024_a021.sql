-- A-021 sobre supresiones. Revertir: 20261012000024_a021.down.sql.
-- A21-01: los otros pedidos que se reenvían a la tienda son los que ESTA llamada suprimió de verdad (suppressed_at = now(),
--         la hora de la transacción), y se buscan DESPUÉS de suprimir. Así, si otro pedido del mismo titular entra mientras
--         tanto y queda suprimido, también se le avisa a la tienda. Antes se enumeraban antes de suprimir (A18-04, A20-02).
create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_digits text; c text; n integer;
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  -- A18-02: el titular con la forma que Live emite, ANTES de gastar la firma.
  if p_order_code is not null and p_order_code !~ '^LV-[0-9A-F]{8}$' then raise exception 'pedido no válido' using errcode = '22023'; end if;
  if p_phone is not null then
    v_digits := regexp_replace(p_phone, '\D', '', 'g');
    if v_digits !~ '^(57)?3[0-9]{9}$' then raise exception 'whatsapp no válido' using errcode = '22023'; end if;
  end if;
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  n := suppress_subject(p_brand, p_order_code, case when p_phone is null then null else right(v_digits, 10) end);
  -- A20-02 + A21-01: por pedido, los OTROS pedidos que esta llamada suprimió se le reenvían (el que ella pidió, no).
  if p_order_code is not null and exists (select 1 from brands where id = p_brand and store_key is not null) then
    for c in select code from orders
              where brand_id = p_brand and suppressed_at = now() and code <> p_order_code and code ~ '^LV-[0-9A-F]{8}$'
              order by code loop
      perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
    end loop;
  end if;
  return n;
end $$;

create or replace function suppress_direct(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_integrated boolean; v_kind text; v_id uuid; n integer; c text;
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
    v_id := suppression_enqueue(p_brand, v_kind, p_order_code, v_phone, n);
    -- A18-04 + A21-01: por pedido, los OTROS pedidos que esta llamada suprimió (mismo celular) se reenvían uno por uno.
    if v_kind = 'pedido' then
      for c in select code from orders
                where brand_id = p_brand and suppressed_at = now() and code <> p_order_code and code ~ '^LV-[0-9A-F]{8}$'
                order by code loop
        perform suppression_enqueue(p_brand, 'pedido', c, null, 0);
      end loop;
    end if;
  else
    insert into store_suppressions (brand_id, kind, local_records, state) values (p_brand, v_kind, n, 'local') returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'registros', n, 'reenvio', v_integrated);
end $$;
