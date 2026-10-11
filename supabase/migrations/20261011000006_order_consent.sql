-- Autorización de datos en el pedido (Ley 1581, C-1 del contrato con Comercio Colombia):
-- texto exacto que vio el comprador, su versión (hash) y la fecha. Obligatoria para pedidos nuevos.
alter table orders add column if not exists consent_text text;
alter table orders add column if not exists consent_version text;
alter table orders add column if not exists consent_at timestamptz;
alter table orders drop constraint if exists orders_consent_check;
-- NOT VALID: los pedidos anteriores a esta migración no tenían casilla; los nuevos la exigen.
alter table orders add constraint orders_consent_check check (
  consent_text is not null and length(consent_text) between 10 and 700 and consent_text !~ '[[:cntrl:]]'
  and consent_version ~ '^[0-9a-f]{12}$' and consent_at is not null
) not valid;
