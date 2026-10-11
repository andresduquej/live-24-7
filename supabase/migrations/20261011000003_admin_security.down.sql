-- Reversión de 20261011000003_admin_security.sql. Solo hay datos temporales (intentos y
-- sesiones revocadas, que caducan en horas). Tras revertir, cambiar SESSION_EPOCH para
-- invalidar cualquier sesión que hubiera quedado revocada solo en la base.
drop function if exists session_is_revoked(text);
drop function if exists session_revoke(text, timestamptz);
drop function if exists login_release(bigint);
drop function if exists login_reserve(text, int, int);
drop table if exists admin_revoked_sessions;
drop table if exists admin_login_attempts;
