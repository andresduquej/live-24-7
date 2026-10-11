-- Reversión de 20261011000010_chat_followup.sql.
-- Borra el chat capturado y los datos de seguimiento: se niega salvo  set live247.allow_chat_down = 'on';
-- Los contactos que nacieron del chat (con su autorización) se CONSERVAN como contactos normales.
do $$
begin
  if to_regclass('public.chat_messages') is not null and exists (select 1 from chat_messages)
     and coalesce(current_setting('live247.allow_chat_down', true), '') <> 'on' then
    raise exception 'Hay mensajes del chat guardados (se perderían). Confirma con set live247.allow_chat_down = on' using errcode = 'P0001';
  end if;
end $$;
drop function if exists followup_claim(integer, integer);
drop function if exists chat_lead_upsert(uuid, text, text, text, timestamptz);
drop table if exists chat_messages;
drop index if exists orders_ref_code;
alter table orders drop constraint if exists orders_ref_check;
alter table orders drop column if exists ref_code;
drop index if exists leads_followup_due;
drop index if exists leads_ref_code_uq;
alter table leads drop constraint if exists leads_followup_check;
alter table leads drop column if exists source, drop column if exists ref_code, drop column if exists intent,
  drop column if exists followup_state, drop column if exists followup_next_at, drop column if exists followup_locked_until,
  drop column if exists followup_at, drop column if exists followup_error, drop column if exists last_visit_at;
