-- Correcciones de la auditoría A-011 (chat y seguimiento, migración 10).
--  A11-04/09  Se vuelve a quitar UPDATE sobre leads al rol del servidor (A-008 H-09). Las escrituras del seguimiento
--             pasan por funciones SECURITY DEFINER acotadas. La autorización del chat se guarda en columnas propias
--             (chat_consent_text/at) y NUNCA pisa la de «Avísame» ni su campaña.
--  A11-02/05  Intentos contados; resultado incierto (tiempo agotado) → «revisar» sin reenviar; arriendo de 600 s
--             con dueño; solo el dueño cierra.
--  A11-01     Límites contra autorizar números ajenos: un número se autoriza como máximo 1 vez cada 7 días por marca.
--  A11-03     La supresión también borra el chat de esa persona; la purga diaria borra el chat de más de 180 días.
--  A11-12     La comparación «ya compró» usa la fecha de la autorización.

alter table leads add column if not exists chat_consent_text text;
alter table leads add column if not exists chat_consent_at timestamptz;
alter table leads add column if not exists followup_attempts integer not null default 0;
alter table leads add column if not exists followup_locked_by uuid;
alter table leads drop constraint if exists leads_followup_check;
alter table leads add constraint leads_followup_check check (
  source in ('avisame','chat')
  and (ref_code is null or ref_code ~ '^[a-z0-9]{10}$')
  and (intent is null or intent in ('compra','precio','talla','envio','pago','contacto','otro'))
  and (followup_state is null or followup_state in ('pendiente','enviado','sin_canal','fallido','compro','revisar'))
  and (followup_error is null or length(followup_error) <= 300)
  and followup_attempts between 0 and 100
  and (chat_consent_text is null or (length(chat_consent_text) between 20 and 600 and chat_consent_text !~ '[[:cntrl:]]'))
);

revoke update on leads from service_role;

-- Autorización desde el chat. Devuelve el ref_code, o null si ese número ya se autorizó hace menos de 7 días.
drop function if exists chat_lead_upsert(uuid, text, text, text, timestamptz);
create or replace function chat_lead_upsert(p_message uuid, p_consent text, p_ref text, p_intent text, p_followup_at timestamptz)
returns text language plpgsql security definer set search_path = public as $$
declare m chat_messages; l leads; v_ref text;
begin
  select * into m from chat_messages where id = p_message;
  if m.id is null or m.phone is null then raise exception 'mensaje sin teléfono' using errcode = '22023'; end if;
  select * into l from leads where brand_id = m.brand_id and whatsapp = m.phone for update;
  if l.id is null then
    insert into leads (request_id, brand_id, campaign_id, whatsapp, consent_text, source, ref_code, intent,
                       chat_consent_text, chat_consent_at, followup_state, followup_next_at)
    values (gen_random_uuid(), m.brand_id, m.campaign_id, m.phone, p_consent, 'chat', p_ref, p_intent,
            p_consent, now(), case when p_followup_at is null then null else 'pendiente' end, p_followup_at)
    returning * into l;
  else
    if l.chat_consent_at is not null and l.chat_consent_at > now() - interval '7 days' then
      update chat_messages set lead_id = l.id where id = p_message;
      return null; -- ya autorizado hace poco: no se programa otro mensaje (A11-01/02)
    end if;
    -- No se toca consent_text ni campaign_id del contacto existente (prueba de «Avísame», A11-04).
    update leads set ref_code = coalesce(ref_code, p_ref), intent = p_intent,
           chat_consent_text = p_consent, chat_consent_at = now(), followup_attempts = 0, followup_error = null,
           followup_state = case when followup_state = 'compro' then followup_state when p_followup_at is null then null else 'pendiente' end,
           followup_next_at = p_followup_at
     where id = l.id returning * into l;
  end if;
  update chat_messages set lead_id = l.id where id = p_message;
  return l.ref_code;
end $$;

drop function if exists followup_claim(integer, integer);
create or replace function followup_claim(p_limit integer, p_lease_seconds integer, p_owner uuid)
returns setof leads language sql security definer set search_path = public as $$
  update leads l set followup_locked_until = now() + make_interval(secs => p_lease_seconds), followup_locked_by = p_owner
   where l.id in (
     select id from leads
      where followup_state = 'pendiente' and followup_next_at <= now()
        and (followup_locked_until is null or followup_locked_until < now())
      order by followup_next_at limit least(greatest(p_limit, 1), 50)
      for update skip locked)
  returning l.*;
$$;

-- Cierre del seguimiento: solo el dueño del arriendo; los reintentos tienen tope (3).
create or replace function followup_finish(p_lead uuid, p_owner uuid, p_state text, p_error text, p_retry_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if p_state not in ('pendiente','enviado','sin_canal','fallido','compro','revisar') then raise exception 'estado' using errcode = '22023'; end if;
  update leads set
         followup_attempts = followup_attempts + case when p_state in ('enviado','pendiente','fallido','revisar') then 1 else 0 end,
         followup_state = case when p_state = 'pendiente' and followup_attempts + 1 >= 3 then 'fallido' else p_state end,
         followup_error = left(p_error, 300),
         followup_at = case when p_state = 'enviado' then now() else followup_at end,
         followup_next_at = case when p_state = 'pendiente' then now() + make_interval(secs => greatest(p_retry_seconds, 60)) else followup_next_at end,
         followup_locked_until = null, followup_locked_by = null
   where id = p_lead and followup_locked_by = p_owner;
  get diagnostics n = row_count;
  return n = 1;
end $$;

create or replace function ref_visit(p_ref text) returns boolean language sql security definer set search_path = public as $$
  update leads set last_visit_at = now() where ref_code = p_ref and p_ref ~ '^[a-z0-9]{10}$' returning true;
$$;

-- Supresión: además del pedido y los contactos, el chat de esa persona en la marca (A11-03).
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
  update store_outbox set body = null, done_at = coalesce(done_at, now()), last_error = 'suprimido', locked_until = null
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
    delete from leads where brand_id = p_brand and lower(email) = any(v_emails);
    get diagnostics n = row_count; n_leads := n_leads + n;
  end if;
  return n_orders + n_leads;
end $$;

-- Purga diaria: también el chat de más de 180 días (A11-03/07; P-39 propone 180 días).
create or replace function purge_old_data() returns jsonb language plpgsql set search_path = public as $$
declare a int; e int; o int; l int; s int; c int;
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
  delete from chat_messages where created_at < now() - interval '180 days';
  get diagnostics c = row_count;
  return jsonb_build_object('intentos', a, 'eventos', e, 'pedidos_anonimizados', o, 'intentos_login', l, 'sesiones_revocadas', s, 'chat', c);
end $$;

revoke execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer,uuid),
  followup_finish(uuid,uuid,text,text,integer), ref_visit(text) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer,uuid), followup_finish(uuid,uuid,text,text,integer), ref_visit(text) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer,uuid),
      followup_finish(uuid,uuid,text,text,integer), ref_visit(text) to service_role;
  end if;
end $$;
