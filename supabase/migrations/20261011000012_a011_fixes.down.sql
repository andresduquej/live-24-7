-- Reversión de 20261011000012_a011_fixes.sql: vuelve a las funciones de las migraciones 3, 10 y 11.
-- Las autorizaciones del chat guardadas en chat_consent_text se pierden si no hay contacto nuevo (se avisa).
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'leads' and column_name = 'chat_consent_text')
     and exists (select 1 from leads where chat_consent_text is not null and source = 'avisame')
     and coalesce(current_setting('live247.allow_a011_down', true), '') <> 'on' then
    raise exception 'Hay autorizaciones del chat sobre contactos de «Avísame» (se perderían). Confirma con set live247.allow_a011_down = on' using errcode = 'P0001';
  end if;
end $$;
drop function if exists followup_finish(uuid, uuid, text, text, integer);
drop function if exists ref_visit(text);
drop function if exists followup_claim(integer, integer, uuid);
drop function if exists chat_lead_upsert(uuid, text, text, text, timestamptz);
create or replace function chat_lead_upsert(
  p_message uuid, p_consent text, p_ref text, p_intent text, p_followup_at timestamptz
) returns text language plpgsql set search_path = public as $$
declare m chat_messages; v_lead uuid; v_ref text;
begin
  select * into m from chat_messages where id = p_message;
  if m.id is null or m.phone is null then raise exception 'mensaje sin teléfono' using errcode = '22023'; end if;
  insert into leads (request_id, brand_id, campaign_id, whatsapp, consent_text, source, ref_code, intent, followup_state, followup_next_at)
  values (gen_random_uuid(), m.brand_id, m.campaign_id, m.phone, p_consent, 'chat', p_ref, p_intent,
          case when p_followup_at is null then null else 'pendiente' end, p_followup_at)
  on conflict (brand_id, whatsapp) where whatsapp is not null do update
     set ref_code = coalesce(leads.ref_code, excluded.ref_code),
         intent = excluded.intent,
         consent_text = excluded.consent_text,
         campaign_id = excluded.campaign_id,
         followup_state = case when leads.followup_state in ('enviado','compro') then leads.followup_state else excluded.followup_state end,
         followup_next_at = case when leads.followup_state in ('enviado','compro') then leads.followup_next_at else excluded.followup_next_at end
  returning id, ref_code into v_lead, v_ref;
  update chat_messages set lead_id = v_lead where id = p_message;
  return v_ref;
end $$;

create or replace function followup_claim(p_limit integer, p_lease_seconds integer)
returns setof leads language sql set search_path = public as $$
  update leads l set followup_locked_until = now() + make_interval(secs => p_lease_seconds)
   where l.id in (
     select id from leads
      where followup_state = 'pendiente' and followup_next_at <= now()
        and (followup_locked_until is null or followup_locked_until < now())
      order by followup_next_at limit least(greatest(p_limit, 1), 50)
      for update skip locked)
  returning l.*;
$$;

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
  -- El envío pendiente no sale con datos reales ni ficticios (A10-01/02); el cuerpo guardado se borra.
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null
   where order_id = any(coalesce(v_ids, '{}'));
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, store_guide = null, store_tracking_url = null, suppressed_at = now(), updated_at = now(),
         store_state = case when store_state in ('pendiente_envio','config') then 'por_revisar' else store_state end,
         store_error = case when store_state in ('pendiente_envio','config') then 'Datos suprimidos antes de enviar' else store_error end
   where id = any(coalesce(v_ids, '{}'));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  if v_emails is not null then
    delete from leads where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  return n_orders + n_leads;
end $$;

create or replace function purge_old_data() returns jsonb language plpgsql set search_path = public as $$
declare a int; e int; o int; l int; s int;
begin
  delete from submit_attempts where created_at < now() - interval '1 day';
  get diagnostics a = row_count;
  delete from events where created_at < now() - interval '180 days';
  get diagnostics e = row_count;
  update orders set nombres = 'anonimizado', telefono = '3000000000', direccion = 'anonimizada',
         complemento = '', correo = null,
         status = case when status in ('entregado','rechazado','cancelado') then status else 'cancelado' end
   where created_at < now() - interval '365 days' and nombres <> 'anonimizado';
  get diagnostics o = row_count;
  delete from admin_login_attempts where created_at < now() - interval '1 day';
  get diagnostics l = row_count;
  delete from admin_revoked_sessions where expires_at < now();
  get diagnostics s = row_count;
  return jsonb_build_object('intentos', a, 'eventos', e, 'pedidos_anonimizados', o, 'intentos_login', l, 'sesiones_revocadas', s);
end $$;
alter table leads drop constraint if exists leads_followup_check;
update leads set followup_state = 'fallido' where followup_state = 'revisar';
alter table leads add constraint leads_followup_check check (
  source in ('avisame','chat')
  and (ref_code is null or ref_code ~ '^[a-z0-9]{10}$')
  and (intent is null or intent in ('compra','precio','talla','envio','pago','contacto','otro'))
  and (followup_state is null or followup_state in ('pendiente','enviado','sin_canal','fallido','compro'))
  and (followup_error is null or length(followup_error) <= 300)
);
alter table leads drop column if exists chat_consent_text, drop column if exists chat_consent_at,
  drop column if exists followup_attempts, drop column if exists followup_locked_by;
revoke execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant update on leads to service_role;  -- estado de la migración 10
    grant execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer) to service_role;
  end if;
end $$;
