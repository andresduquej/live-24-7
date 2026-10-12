-- A-020 sobre supresiones, códigos de pedido y reintentos. Revertir: 20261012000023_a020.down.sql.
-- A20-02: si la tienda pide suprimir un pedido, Live suprime a todo el titular (mismo celular, suppress_subject) y le
--         reenvía los OTROS pedidos que suprimió (el que ella pidió no): lo que Live suprime es lo que la tienda recibe.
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

-- A20-03: el código del pedido tiene la forma que Live emite (LV- + 8 hexadecimales en mayúscula; /api/solicitudes lo genera así).
--         Así todo pedido suprimido se puede reenviar a la tienda (store_suppressions y la tienda exigen esa forma).
-- A21-02: si hay pedidos viejos fuera de formato, la migración se DETIENE y lo dice: una restricción «not valid» dejaría esas
--         filas sin poder actualizarse (ni suprimirse). Corregirlos es una decisión aparte: la tienda conoce esos códigos.
do $$
declare n integer;
begin
  select count(*) into n from orders where code !~ '^LV-[0-9A-F]{8}$';
  if n > 0 then
    raise exception 'hay % pedido(s) con código fuera de formato (LV- + 8 hexadecimales en mayúscula): corríjalos antes de esta migración (A21-02)', n
      using errcode = '23514';
  end if;
end $$;
alter table orders drop constraint if exists orders_code_canonico;
alter table orders add constraint orders_code_canonico check (code ~ '^LV-[0-9A-F]{8}$');

-- A20-05: «Reintentar» del panel, en la base y con su reloj: si un ciclo tiene el arriendo vigente (el envío está en curso),
--         no se toca y responde false. Si no, reabre el envío (o lo crea) y deja el pedido «pendiente_envio», como antes.
create or replace function outbox_retry(p_order uuid)
returns boolean language plpgsql set search_path = public as $$
declare v_brand uuid; v_state text; v_supp timestamptz;
begin
  select brand_id, store_state, suppressed_at into v_brand, v_state, v_supp
    from orders where id = p_order and deleted_at is null for update;
  if not found or v_supp is not null or coalesce(v_state, '') not in ('sin_enviar', 'por_revisar', 'config', 'pendiente_envio') then
    return false;
  end if;
  update store_outbox set done_at = null, next_at = now(), attempts = 0, last_error = null, retry_from = now(), locked_until = null, locked_by = null
   where order_id = p_order and (locked_until is null or locked_until <= now());
  if not found then
    if exists (select 1 from store_outbox where order_id = p_order) then return false; end if; -- envío en curso: no se toca
    insert into store_outbox (order_id, brand_id, next_at, retry_from) values (p_order, v_brand, now(), now());
  end if;
  update orders set store_state = 'pendiente_envio', store_error = null, updated_at = now() where id = p_order;
  return true;
end $$;

revoke execute on function outbox_retry(uuid) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function outbox_retry(uuid) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function outbox_retry(uuid) to service_role;
  end if;
end $$;
