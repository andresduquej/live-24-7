-- Supresión pedida directamente a Live (Ley 1581) y su reenvío a la tienda (T3, RESPUESTA-5 §4).
-- El operador registra en el panel una solicitud que llegó a Live: Live suprime lo suyo (suppress_subject) y, si la marca
-- está integrada, deja en la MISMA transacción un reenvío para la tienda (cola con arriendo, como store_outbox).
-- El dato del titular (pedido LV-… o WhatsApp) solo se guarda mientras falta reenviarlo; después queda su hash.
create table if not exists store_suppressions (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands(id) on delete cascade,
  kind text not null check (kind in ('pedido', 'whatsapp')),
  pedido_live text check (pedido_live ~ '^LV-[0-9A-F]{8}$'),
  whatsapp text check (whatsapp ~ '^3[0-9]{9}$'),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  local_records integer not null default 0 check (local_records >= 0),
  state text not null check (state in ('local', 'pendiente', 'enviado', 'fallido')),
  attempts integer not null default 0 check (attempts >= 0),
  next_at timestamptz not null default now(),
  locked_until timestamptz,
  locked_by uuid,
  last_error text check (char_length(last_error) <= 300),
  store_request text check (char_length(store_request) <= 80),
  store_deadline date,
  created_at timestamptz not null default now(),
  retry_from timestamptz,
  sent_at timestamptz,
  -- Mientras se puede reenviar (pendiente o fallido) el dato está; solo local o ya enviado, no.
  constraint store_suppressions_subject check (
    case when state in ('pendiente', 'fallido')
      then (kind = 'pedido' and pedido_live is not null and whatsapp is null) or (kind = 'whatsapp' and whatsapp is not null and pedido_live is null)
      else pedido_live is null and whatsapp is null end)
);
-- La misma solicitud repetida mientras está pendiente no se duplica.
create unique index if not exists store_suppressions_pending_uq on store_suppressions (brand_id, subject_hash) where state = 'pendiente';
create index if not exists store_suppressions_due on store_suppressions (next_at) where state = 'pendiente';
create index if not exists store_suppressions_recent on store_suppressions (created_at desc);
alter table store_suppressions enable row level security;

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

create or replace function suppression_claim(p_limit integer, p_lease_seconds integer, p_owner uuid)
returns table (id uuid, brand_id uuid, store_key text, pedido_live text, whatsapp text, attempts integer, created_at timestamptz, retry_from timestamptz)
language sql set search_path = public as $$
  with c as (
    update store_suppressions s set locked_until = now() + make_interval(secs => p_lease_seconds), locked_by = p_owner
     where s.id in (
       select x.id from store_suppressions x
        where x.state = 'pendiente' and x.next_at <= now() and (x.locked_until is null or x.locked_until < now())
        order by x.next_at limit least(greatest(p_limit, 1), 50)
        for update skip locked)
    returning s.*)
  select c.id, c.brand_id, b.store_key, c.pedido_live, c.whatsapp, c.attempts, c.created_at, c.retry_from
    from c join brands b on b.id = c.brand_id;
$$;

-- Solo quien tomó el reenvío lo cierra. Enviado → se borra el dato del titular (queda el hash).
create or replace function suppression_finish(p_id uuid, p_owner uuid, p_state text, p_attempts integer, p_next_at timestamptz,
                                              p_error text, p_request text, p_deadline date)
returns boolean language plpgsql set search_path = public as $$
begin
  if p_state not in ('pendiente', 'enviado', 'fallido') then raise exception 'estado' using errcode = '22023'; end if;
  update store_suppressions set
    state = p_state, attempts = greatest(p_attempts, 0), locked_until = null, locked_by = null,
    next_at = case when p_state = 'pendiente' then coalesce(p_next_at, now()) else next_at end,
    last_error = case when p_state = 'enviado' then null else left(p_error, 300) end,
    store_request = case when p_state = 'enviado' then left(p_request, 80) else store_request end,
    store_deadline = case when p_state = 'enviado' then p_deadline else store_deadline end,
    sent_at = case when p_state = 'enviado' then now() else sent_at end,
    pedido_live = case when p_state = 'enviado' then null else pedido_live end,
    whatsapp = case when p_state = 'enviado' then null else whatsapp end
   where id = p_id and locked_by = p_owner and state = 'pendiente';
  return found;
end $$;

-- «Reintentar» (panel): un fallido vuelve a la cola con 72 h nuevas.
create or replace function suppression_retry(p_id uuid)
returns boolean language plpgsql set search_path = public as $$
begin
  update store_suppressions set state = 'pendiente', next_at = now(), retry_from = now(), last_error = null, locked_until = null, locked_by = null
   where id = p_id and state = 'fallido'
     and not exists (select 1 from store_suppressions o where o.brand_id = store_suppressions.brand_id
                       and o.subject_hash = store_suppressions.subject_hash and o.state = 'pendiente');
  return found;
end $$;

revoke all on store_suppressions from public;
revoke execute on function suppress_direct(uuid, text, text), suppression_claim(integer, integer, uuid),
  suppression_finish(uuid, uuid, text, integer, timestamptz, text, text, date), suppression_retry(uuid) from public;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on store_suppressions from %I', r);
      execute format('revoke execute on function suppress_direct(uuid,text,text), suppression_claim(integer,integer,uuid), suppression_finish(uuid,uuid,text,integer,timestamptz,text,text,date), suppression_retry(uuid) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select on store_suppressions to service_role;
    grant execute on function suppress_direct(uuid,text,text), suppression_claim(integer,integer,uuid), suppression_finish(uuid,uuid,text,integer,timestamptz,text,text,date), suppression_retry(uuid) to service_role;
  end if;
end $$;
