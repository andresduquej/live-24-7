-- Reversión de 20261011000003_admin_security.sql. Solo hay datos temporales (intentos y
-- sesiones revocadas, que caducan en horas). Tras revertir, cambiar SESSION_EPOCH para
-- invalidar cualquier sesión que hubiera quedado revocada solo en la base.
-- Restaura purge_old_data sin las tablas del panel.
create or replace function purge_old_data() returns jsonb language plpgsql set search_path = public as $$
declare a int; e int; o int;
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
  return jsonb_build_object('intentos', a, 'eventos', e, 'pedidos_anonimizados', o);
end $$;
drop function if exists session_is_revoked(text);
drop function if exists session_revoke(text, timestamptz);
drop function if exists login_release(bigint);
drop function if exists login_reserve(text, int, int);
drop table if exists admin_revoked_sessions;
drop table if exists admin_login_attempts;
