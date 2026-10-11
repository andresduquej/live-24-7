drop function if exists campaign_metrics(timestamptz);
delete from events where type = 'watch';
alter table events drop constraint if exists events_watch_seconds;
alter table events drop constraint if exists events_type_check;
alter table events add constraint events_type_check
  check (type in ('view','play','ended','replay','store_click','form_submit','wa_click'));
