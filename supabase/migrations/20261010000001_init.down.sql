-- Reversión del esquema inicial. Solo para el proyecto vacío del piloto: BORRA las tablas y sus datos.
drop table if exists events;
drop table if exists submit_attempts;
drop table if exists orders;
drop table if exists scheduled_comments;
drop table if exists campaigns;
drop table if exists products;
drop table if exists brands;
