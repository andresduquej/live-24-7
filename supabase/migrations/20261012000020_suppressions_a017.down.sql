-- Revierte 20261012000020_suppressions_a017: vuelven el hash sin clave y el índice de solo pendientes. Las filas que ya no
-- tienen el dato reciben un hash de relleno hecho con su id (el hash real se borró a propósito y no se puede recuperar).
alter table store_suppressions add column if not exists subject_hash text;
update store_suppressions set subject_hash = case
    when coalesce(pedido_live, whatsapp) is not null then encode(sha256(convert_to(kind || ':' || coalesce(pedido_live, whatsapp), 'UTF8')), 'hex')
    else encode(sha256(convert_to('sin-dato:' || id::text, 'UTF8')), 'hex') end
 where subject_hash is null;
alter table store_suppressions alter column subject_hash set not null;
alter table store_suppressions drop constraint if exists store_suppressions_subject_hash_check;
alter table store_suppressions add constraint store_suppressions_subject_hash_check check (subject_hash ~ '^[0-9a-f]{64}$');
drop index if exists store_suppressions_active_uq;
create unique index if not exists store_suppressions_pending_uq on store_suppressions (brand_id, subject_hash) where state = 'pendiente';

create or replace function suppress_direct(p_brand uuid, p_order_code text, p_phone text)
returns jsonb language plpgsql set search_path = public as $$
declare v_phone text; v_integrated boolean; v_kind text; v_hash text; v_id uuid; n integer;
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
  v_hash := encode(sha256(convert_to(v_kind || ':' || coalesce(p_order_code, v_phone), 'UTF8')), 'hex');
  n := suppress_subject(p_brand, p_order_code, v_phone);
  if v_integrated then
    insert into store_suppressions (brand_id, kind, pedido_live, whatsapp, subject_hash, local_records, state)
    values (p_brand, v_kind, p_order_code, v_phone, v_hash, n, 'pendiente')
    on conflict (brand_id, subject_hash) where state = 'pendiente' do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from store_suppressions where brand_id = p_brand and subject_hash = v_hash and state = 'pendiente';
      update store_suppressions set local_records = local_records + n where id = v_id;
    end if;
  else
    insert into store_suppressions (brand_id, kind, subject_hash, local_records, state)
    values (p_brand, v_kind, v_hash, n, 'local') returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'registros', n, 'reenvio', v_integrated);
end $$;

create or replace function suppression_retry(p_id uuid)
returns boolean language plpgsql set search_path = public as $$
begin
  update store_suppressions set state = 'pendiente', next_at = now(), retry_from = now(), last_error = null, locked_until = null, locked_by = null
   where id = p_id and state = 'fallido'
     and not exists (select 1 from store_suppressions o where o.brand_id = store_suppressions.brand_id
                       and o.subject_hash = store_suppressions.subject_hash and o.state = 'pendiente');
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
  insert into store_suppressions (brand_id, kind, subject_hash, local_records, state)
  values (p_brand, 'correo', encode(sha256(convert_to('correo:' || v_email, 'UTF8')), 'hex'), n, 'local')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'registros', n, 'pedidos', coalesce(array_length(v_codes, 1), 0));
end $$;

create or replace function suppress_signed(p_hash text, p_ttl_seconds integer, p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
begin
  if not nonce_use(p_hash, p_ttl_seconds) then return null; end if;
  return suppress_subject(p_brand, p_order_code, p_phone);
end $$;
