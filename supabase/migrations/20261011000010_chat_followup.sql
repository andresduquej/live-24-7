-- Chat del live → panel y seguimiento automático (D-52).
--  * chat_messages: lo que escriben los visitantes (texto, teléfono/correo detectados, intención).
--  * leads: también nacen del chat (source='chat') CON autorización expresa; ref_code = identificador del enlace
--    personalizado; seguimiento (Botcake send_flow) en cola con arriendo, como store_outbox.
--  * orders.ref_code: el pedido que llegó por ese enlace (conversión del seguimiento).

create table if not exists chat_messages (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references campaigns(id) on delete cascade,
  brand_id     uuid not null references brands(id) on delete cascade,
  session_hash text check (session_hash is null or session_hash ~ '^[0-9a-f]{16,64}$'),
  viewer_name  text not null check (length(viewer_name) between 1 and 40 and viewer_name !~ '[[:cntrl:]]'),
  body         text not null check (length(body) between 1 and 200 and body !~ '[[:cntrl:]]'),
  phone        text check (phone is null or phone ~ '^573[0-9]{9}$'),
  email        text check (email is null or (length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  intent       text not null default 'otro' check (intent in ('compra','precio','talla','envio','pago','contacto','otro')),
  at_second    integer check (at_second is null or at_second between 0 and 86400),
  lead_id      uuid references leads(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists chat_messages_created on chat_messages (created_at desc);
create index if not exists chat_messages_phone on chat_messages (created_at desc) where phone is not null;
alter table chat_messages enable row level security;

alter table leads add column if not exists source text not null default 'avisame';
alter table leads add column if not exists ref_code text;
alter table leads add column if not exists intent text;
alter table leads add column if not exists followup_state text;
alter table leads add column if not exists followup_next_at timestamptz;
alter table leads add column if not exists followup_locked_until timestamptz;
alter table leads add column if not exists followup_at timestamptz;
alter table leads add column if not exists followup_error text;
alter table leads add column if not exists last_visit_at timestamptz;
alter table leads drop constraint if exists leads_followup_check;
alter table leads add constraint leads_followup_check check (
  source in ('avisame','chat')
  and (ref_code is null or ref_code ~ '^[a-z0-9]{10}$')
  and (intent is null or intent in ('compra','precio','talla','envio','pago','contacto','otro'))
  and (followup_state is null or followup_state in ('pendiente','enviado','sin_canal','fallido','compro'))
  and (followup_error is null or length(followup_error) <= 300)
);
create unique index if not exists leads_ref_code_uq on leads (ref_code) where ref_code is not null;
create index if not exists leads_followup_due on leads (followup_next_at) where followup_state = 'pendiente';

alter table orders add column if not exists ref_code text;
alter table orders drop constraint if exists orders_ref_check;
alter table orders add constraint orders_ref_check check (ref_code is null or ref_code ~ '^[a-z0-9]{10}$');
create index if not exists orders_ref_code on orders (ref_code) where ref_code is not null;

-- Autorización desde el chat: crea o reutiliza el contacto (uno por marca y número), le asigna un enlace propio
-- y programa el seguimiento. Devuelve el ref_code.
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

-- Toma seguimientos vencidos con arriendo (varias instancias no envían el mismo).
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

revoke execute on function chat_lead_upsert(uuid, text, text, text, timestamptz), followup_claim(integer, integer) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on chat_messages from %I', r);
      execute format('revoke execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on chat_messages to service_role;
    grant update on leads to service_role;  -- seguimiento, visitas y autorización repetida
    grant execute on function chat_lead_upsert(uuid,text,text,text,timestamptz), followup_claim(integer,integer) to service_role;
  end if;
end $$;
