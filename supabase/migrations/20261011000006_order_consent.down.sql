-- Reversión de 20261011000006_order_consent.sql. ⚠️ Pierde la prueba de autorización de los pedidos:
-- antes de revertir con datos reales, respaldar: create table orders_consent_backup as
--   select id, consent_text, consent_version, consent_at from orders where consent_text is not null;
alter table orders drop constraint if exists orders_consent_check;
alter table orders drop column if exists consent_at;
alter table orders drop column if exists consent_version;
alter table orders drop column if exists consent_text;
