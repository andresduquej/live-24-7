-- Reversión de 20261011000009_store_integration.sql.
-- Se niega si hay envíos pendientes a la tienda (se perderían) salvo  set live247.allow_store_down = 'on';
-- El estado de la tienda de cada pedido se copia a orders_store_backup antes de borrar columnas.
-- A10-12: la comprobación va anidada y con execute, para que el down se pueda repetir sin la tabla.
do $$
declare pending boolean;
begin
  if to_regclass('public.store_outbox') is not null then
    execute 'select exists (select 1 from store_outbox where done_at is null)' into pending;
    if pending and coalesce(current_setting('live247.allow_store_down', true), '') <> 'on' then
      raise exception 'Hay pedidos pendientes de enviar a la tienda. Confirma con set live247.allow_store_down = on' using errcode = 'P0001';
    end if;
  end if;
end $$;
create table if not exists orders_store_backup (id uuid primary key, data jsonb not null);
revoke all on orders_store_backup from public;
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'orders' and column_name = 'store_state') then
    insert into orders_store_backup
      select id, jsonb_build_object('dane_code', dane_code, 'consent_store_version', consent_store_version, 'store_state', store_state,
             'store_code', store_code, 'store_status', store_status, 'store_total_cop', store_total_cop, 'store_error', store_error,
             'store_guide', store_guide, 'store_carrier', store_carrier, 'store_tracking_url', store_tracking_url, 'suppressed_at', suppressed_at)
        from orders where store_state is not null or dane_code is not null or suppressed_at is not null
      on conflict (id) do update set data = excluded.data;
  end if;
end $$;
drop trigger if exists orders_enqueue_store on orders;
drop function if exists orders_enqueue_store();
drop function if exists suppress_subject(uuid, text, text);
drop function if exists nonce_use(text, integer);
drop function if exists outbox_claim(integer, integer);
drop table if exists integration_nonces;
drop table if exists store_outbox;
drop index if exists orders_store_poll_idx;
alter table orders drop constraint if exists orders_store_check;
alter table orders drop column if exists dane_code, drop column if exists consent_store_version, drop column if exists store_state,
  drop column if exists store_code, drop column if exists store_status, drop column if exists store_total_cop,
  drop column if exists store_error, drop column if exists store_guide, drop column if exists store_carrier,
  drop column if exists store_tracking_url, drop column if exists store_checked_at, drop column if exists suppressed_at, drop column if exists store_send_after;
drop index if exists brands_store_key_uq;
alter table brands drop constraint if exists brands_store_key_check;
alter table brands drop column if exists store_key;
alter table products drop constraint if exists products_options_shape;
alter table products add constraint products_options_shape check (jsonb_typeof(options) = 'object' and pg_column_size(options) < 8192) not valid;
