-- Reversión de 20261011000002_metrics.sql.
-- Los eventos 'watch' no caben en la restricción anterior: se MUEVEN a una tabla de respaldo
-- (A-005 M-04), no se pierden. Para volver: aplicar la migración y luego
--   insert into events overriding system value select * from events_watch_backup; drop table events_watch_backup;
drop function if exists campaign_metrics(timestamptz);
drop index if exists events_created_cover;
create table if not exists events_watch_backup (like events including defaults);
revoke all on events_watch_backup from public;
insert into events_watch_backup select * from events where type = 'watch';
delete from events where type = 'watch';
alter table events drop constraint if exists events_watch_seconds;
alter table events drop constraint if exists events_type_check;
alter table events add constraint events_type_check
  check (type in ('view','play','ended','replay','store_click','form_submit','wa_click'));
