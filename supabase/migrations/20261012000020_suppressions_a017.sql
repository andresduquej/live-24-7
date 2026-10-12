-- A-017 sobre las supresiones (D-67/D-68). Revertir: 20261012000020_suppressions_a017.down.sql.
-- A17-01: suppress_signed (la supresión que llega de la tienda) exige un solo titular, como la ruta.
-- A17-04: no se guarda ni el hash del titular: un hash sin clave de un pedido o de un celular se revierte por fuerza bruta.
--         Mientras falta reenviar, la fila tiene el dato; después solo quedan fecha, marca, tipo, conteo y el número de la tienda.
-- A17-05: la misma persona no se duplica mientras su dato sigue guardado (pendiente o fallida): se suma o se reabre.
create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
begin
  if (p_order_code is null) = (p_phone is null) then raise exception 'un titular: pedido o whatsapp' using errcode = '22023'; end if; -- A17-01
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  return suppress_subject(p_brand, p_order_code, p_phone);
end $$;

-- Duplicados activos que ya existan (misma persona pendiente y fallida): queda una (la pendiente o la más reciente) con el conteo sumado.
with d as (
  select id, local_records, first_value(id) over w as keep, row_number() over w as rn
    from store_suppressions
   where state in ('pendiente', 'fallido')
  window w as (partition by brand_id, kind, coalesce(pedido_live, whatsapp) order by (state = 'pendiente') desc, created_at desc)
), m as (
  update store_suppressions s set local_records = s.local_records + x.extra
    from (select keep, sum(local_records) as extra from d where rn > 1 group by keep) x
   where s.id = x.keep
  returning s.id
)
delete from store_suppressions s using d where s.id = d.id and d.rn > 1;

drop index if exists store_suppressions_pending_uq;
alter table store_suppressions drop column if exists subject_hash;
create unique index if not exists store_suppressions_active_uq
  on store_suppressions (brand_id, kind, (coalesce(pedido_live, whatsapp))) where state in ('pendiente', 'fallido');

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

create or replace function suppression_retry(p_id uuid)
returns boolean language plpgsql set search_path = public as $$
begin
  -- El índice único ya impide que la misma persona esté a la vez pendiente y fallida (A17-05).
  update store_suppressions set state = 'pendiente', next_at = now(), retry_from = now(), last_error = null, locked_until = null, locked_by = null
   where id = p_id and state = 'fallido';
  return found;
end $$;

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
