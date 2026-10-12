drop index if exists brands_live_domain_key;
alter table brands drop constraint if exists brands_live_domain_check;
alter table brands drop column if exists live_domain_verified_at, drop column if exists live_domain_token, drop column if exists live_domain;
