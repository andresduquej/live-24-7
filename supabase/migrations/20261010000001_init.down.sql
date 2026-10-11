-- Reversión del esquema inicial. Solo para el proyecto vacío del piloto: BORRA las tablas y sus datos.
drop function if exists purge_old_data();
drop function if exists allow_submit(text, int, int);
drop table if exists order_status_changes;
drop table if exists events;
drop table if exists submit_attempts;
drop table if exists orders;
drop function if exists orders_touch();
drop table if exists scheduled_comments;
drop table if exists campaigns;
drop table if exists products;
drop table if exists brands;
