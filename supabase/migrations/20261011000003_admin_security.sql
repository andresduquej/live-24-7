-- P-23: límite de intentos de login y revocación de sesiones del panel en la base de datos,
-- compartidos por todas las instancias (Vercel) y persistentes entre reinicios.
-- Las claves llegan ya resumidas (hash de IP, sha256 del token); aquí no hay datos personales.

create table if not exists admin_login_attempts (
  id          bigint generated always as identity primary key,
  key         text not null check (length(key) between 1 and 100),
  created_at  timestamptz not null default now()
);
create index if not exists admin_login_attempts_key on admin_login_attempts (key, created_at);

create table if not exists admin_revoked_sessions (
  token_hash  text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at  timestamptz not null
);

alter table admin_login_attempts   enable row level security;
alter table admin_revoked_sessions enable row level security;
revoke all on admin_login_attempts, admin_revoked_sessions from public;

-- Reserva un intento de forma atómica (bloqueo por clave). Devuelve el id reservado, o null si
-- la clave ya está en el tope. Se reserva ANTES de comprobar la contraseña (A-004).
create or replace function login_reserve(p_key text, p_max int, p_window_seconds int)
returns bigint language plpgsql set search_path = public as $$
declare n int; new_id bigint;
begin
  if p_max < 1 or p_window_seconds < 1 or p_key is null or length(p_key) not between 1 and 100 then
    raise exception 'parámetros de límite inválidos' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('login:' || p_key, 0));
  delete from admin_login_attempts where key = p_key and created_at < now() - make_interval(secs => p_window_seconds);
  select count(*) into n from admin_login_attempts where key = p_key;
  if n >= p_max then return null; end if;
  insert into admin_login_attempts (key) values (p_key) returning id into new_id;
  return new_id;
end $$;

-- Devuelve el intento reservado (contraseña correcta: no cuenta como fallo).
create or replace function login_release(p_id bigint)
returns void language sql set search_path = public as $$
  delete from admin_login_attempts where id = p_id;
$$;

create or replace function session_revoke(p_token_hash text, p_expires_at timestamptz)
returns void language plpgsql set search_path = public as $$
begin
  if p_expires_at > now() + interval '1 day' then raise exception 'caducidad inválida' using errcode = '22023'; end if;
  delete from admin_revoked_sessions where expires_at < now();
  insert into admin_revoked_sessions (token_hash, expires_at) values (p_token_hash, p_expires_at)
  on conflict (token_hash) do nothing;
end $$;

create or replace function session_is_revoked(p_token_hash text)
returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from admin_revoked_sessions where token_hash = p_token_hash and expires_at >= now());
$$;

-- Conservación (A-007 A7-02): la purga diaria también limpia intentos de login (>1 día) y sesiones revocadas vencidas.
create or replace function purge_old_data() returns jsonb language plpgsql set search_path = public as $$
declare a int; e int; o int; l int; s int;
begin
  delete from submit_attempts where created_at < now() - interval '1 day';
  get diagnostics a = row_count;
  delete from events where created_at < now() - interval '180 days';
  get diagnostics e = row_count;
  update orders set nombres = 'anonimizado', telefono = '3000000000', direccion = 'anonimizada',
         complemento = '', correo = null,
         status = case when status in ('entregado','rechazado','cancelado') then status else 'cancelado' end
   where created_at < now() - interval '365 days' and nombres <> 'anonimizado';
  get diagnostics o = row_count;
  delete from admin_login_attempts where created_at < now() - interval '1 day';
  get diagnostics l = row_count;
  delete from admin_revoked_sessions where expires_at < now();
  get diagnostics s = row_count;
  return jsonb_build_object('intentos', a, 'eventos', e, 'pedidos_anonimizados', o, 'intentos_login', l, 'sesiones_revocadas', s);
end $$;
create index if not exists admin_login_attempts_created on admin_login_attempts (created_at);

revoke execute on function login_reserve(text, int, int), login_release(bigint),
  session_revoke(text, timestamptz), session_is_revoked(text) from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on admin_login_attempts, admin_revoked_sessions from %I', r);
      execute format('revoke all on sequence admin_login_attempts_id_seq from %I', r);
      execute format('revoke execute on function login_reserve(text,int,int), login_release(bigint), session_revoke(text,timestamptz), session_is_revoked(text) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function login_reserve(text,int,int), login_release(bigint),
      session_revoke(text,timestamptz), session_is_revoked(text) to service_role;
  end if;
end $$;
