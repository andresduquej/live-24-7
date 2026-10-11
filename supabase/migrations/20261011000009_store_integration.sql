-- Integración con la tienda (contrato integracion-live-v1, P-36 / D-49).
--  * brands.store_key: clave de la marca integrada (el token va en el entorno: TIENDA_TOKEN_<CLAVE>).
--  * Los SKU van en products.options.skus («talla|color» → SKU), sin columna nueva.
--  * store_outbox: cola de envío (cuerpo congelado en el primer intento, reintentos, arriendo para varias instancias).
--  * orders.store_*: estado del pedido en la tienda, guía y transportadora (Pancake → Dropi, D-49).
--  * integration_nonces: firmas ya usadas (avisos de la tienda: supresión), contra reenvíos.

-- Los SKU por variante viven en products.options: se amplía el tope de tamaño (12 tallas × 20 colores).
alter table products drop constraint if exists products_options_shape;
alter table products add constraint products_options_shape check (jsonb_typeof(options) = 'object' and pg_column_size(options) < 32768);

alter table brands add column if not exists store_key text;
alter table brands drop constraint if exists brands_store_key_check;
alter table brands add constraint brands_store_key_check check (store_key is null or store_key ~ '^[a-z0-9_]{2,30}$');
create unique index if not exists brands_store_key_uq on brands (store_key) where store_key is not null;

alter table orders add column if not exists dane_code text;
alter table orders add column if not exists consent_store_version text;
alter table orders add column if not exists store_state text;          -- null = marca sin integrar
alter table orders add column if not exists store_code text;
alter table orders add column if not exists store_status text;         -- estado tal como lo dice la tienda
alter table orders add column if not exists store_total_cop integer;
alter table orders add column if not exists store_error text;
alter table orders add column if not exists store_guide text;
alter table orders add column if not exists store_carrier text;
alter table orders add column if not exists store_tracking_url text;
alter table orders add column if not exists store_checked_at timestamptz;
alter table orders add column if not exists suppressed_at timestamptz;
alter table orders add column if not exists store_send_after timestamptz;  -- tras la ventana del upsell
alter table orders drop constraint if exists orders_store_check;
alter table orders add constraint orders_store_check check (
  (store_state is null or store_state in ('pendiente_envio','enviado','por_revisar','rechazado_tienda','sin_enviar','config'))
  and (dane_code is null or dane_code ~ '^[0-9]{5}$')
  and (consent_store_version is null or length(consent_store_version) between 1 and 64)
  and (store_code is null or length(store_code) <= 60)
  and (store_status is null or store_status ~ '^[a-z_]{2,30}$')
  and (store_error is null or length(store_error) <= 300)
  and (store_guide is null or length(store_guide) <= 60)
  and (store_carrier is null or length(store_carrier) <= 60)
  and (store_tracking_url is null or (store_tracking_url ~ '^https://' and length(store_tracking_url) <= 500))
);
-- Restaurar lo que guardó un down anterior.
do $$
begin
  if to_regclass('public.orders_store_backup') is not null then
    update orders o set dane_code = b.data->>'dane_code', consent_store_version = b.data->>'consent_store_version',
           store_state = b.data->>'store_state', store_code = b.data->>'store_code', store_status = b.data->>'store_status',
           store_total_cop = (b.data->>'store_total_cop')::integer, store_error = b.data->>'store_error',
           store_guide = b.data->>'store_guide', store_carrier = b.data->>'store_carrier',
           store_tracking_url = b.data->>'store_tracking_url', suppressed_at = (b.data->>'suppressed_at')::timestamptz
      from orders_store_backup b where b.id = o.id;
    drop table orders_store_backup;
  end if;
end $$;
create index if not exists orders_store_poll_idx on orders (store_checked_at) where store_state = 'enviado';

create table if not exists store_outbox (
  order_id      uuid primary key references orders(id) on delete cascade,
  brand_id      uuid not null references brands(id) on delete restrict,
  body          jsonb,                       -- se congela en el primer intento (B9: mismo cuerpo siempre)
  attempts      integer not null default 0 check (attempts between 0 and 1000),
  next_at       timestamptz not null,
  locked_until  timestamptz,
  done_at       timestamptz,
  last_error    text check (last_error is null or length(last_error) <= 300),
  created_at    timestamptz not null default now(),
  check (body is null or (jsonb_typeof(body) = 'object' and pg_column_size(body) < 32768))
);
create index if not exists store_outbox_due_idx on store_outbox (next_at) where done_at is null;
alter table store_outbox enable row level security;

-- Al crear un pedido de marca integrada se encola en la MISMA transacción (nunca queda un pedido sin envío).
create or replace function orders_enqueue_store() returns trigger language plpgsql set search_path = public as $$
begin
  if new.store_state = 'pendiente_envio' then
    insert into store_outbox (order_id, brand_id, next_at) values (new.id, new.brand_id, coalesce(new.store_send_after, now()))
      on conflict (order_id) do nothing;
  end if;
  return new;
end $$;
revoke execute on function orders_enqueue_store() from public;
drop trigger if exists orders_enqueue_store on orders;
create trigger orders_enqueue_store after insert on orders for each row execute function orders_enqueue_store();

-- Toma hasta p_limit envíos vencidos con arriendo (varias instancias no envían el mismo a la vez).
create or replace function outbox_claim(p_limit integer, p_lease_seconds integer)
returns setof store_outbox language sql set search_path = public as $$
  update store_outbox o set locked_until = now() + make_interval(secs => p_lease_seconds)
   where o.order_id in (
     select order_id from store_outbox
      where done_at is null and next_at <= now() and (locked_until is null or locked_until < now())
      order by next_at limit least(greatest(p_limit, 1), 50)
      for update skip locked)
  returning o.*;
$$;

create table if not exists integration_nonces (
  sig_hash   text primary key check (sig_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);
alter table integration_nonces enable row level security;

-- Registra una firma; false si ya se usó (reenvío). Purga las vencidas.
create or replace function nonce_use(p_hash text, p_ttl_seconds integer)
returns boolean language plpgsql set search_path = public as $$
declare n integer;
begin
  delete from integration_nonces where expires_at < now();
  insert into integration_nonces values (p_hash, now() + make_interval(secs => p_ttl_seconds)) on conflict do nothing;
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- Supresión de datos (Ley 1581) a pedido de la tienda: anonimiza los pedidos del titular en esa marca y borra sus
-- contactos «Avísame». Conserva montos, estados y la prueba de autorización (sin datos de contacto).
create or replace function suppress_subject(p_brand uuid, p_order_code text, p_phone text)
returns integer language plpgsql set search_path = public as $$
declare v_phone text; n_orders integer; n_leads integer := 0;
begin
  if p_order_code is null and p_phone is null then raise exception 'falta titular' using errcode = '22023'; end if;
  if p_phone is not null then v_phone := right(regexp_replace(p_phone, '\D', '', 'g'), 10); end if;
  if v_phone is null then
    select right(telefono, 10) into v_phone from orders where brand_id = p_brand and code = p_order_code and suppressed_at is null;
  end if;
  update orders set nombres = '[suprimido]', telefono = '3000000000', direccion = '[suprimido]', complemento = '',
         correo = null, suppressed_at = now(), updated_at = now()
   where brand_id = p_brand and suppressed_at is null
     and ((p_order_code is not null and code = p_order_code) or (v_phone is not null and right(telefono, 10) = v_phone));
  get diagnostics n_orders = row_count;
  if v_phone is not null then
    delete from leads where brand_id = p_brand and right(regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g'), 10) = v_phone;
    get diagnostics n_leads = row_count;
  end if;
  return n_orders + n_leads;
end $$;

revoke execute on function outbox_claim(integer, integer), nonce_use(text, integer), suppress_subject(uuid, text, text) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on store_outbox, integration_nonces from %I', r);
      execute format('revoke execute on function outbox_claim(integer,integer), nonce_use(text,integer), suppress_subject(uuid,text,text) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on store_outbox, integration_nonces to service_role;
    grant execute on function outbox_claim(integer,integer), nonce_use(text,integer), suppress_subject(uuid,text,text) to service_role;
  end if;
end $$;
