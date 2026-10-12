#!/usr/bin/env bash
# Base de datos local para pruebas: Postgres 17 + PostgREST 14.12 (mismas piezas que Supabase).
# Uso: bash scripts/db-local.sh up | down | reset | check | wipe --yes
#   reset = detener y volver a levantar (conserva los datos de la base persistente); wipe --yes = BORRA los datos.
# Solo local (127.0.0.1). No toca el proyecto de Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."

# Variables opcionales para una segunda instancia aislada (p. ej. otra rama):
#   DB_NAME=live247b PG_PORT=55442 REST_PORT=55443 bash scripts/db-local.sh up
N="${DB_NAME:-live247}"
NET=$N-net; PG=$N-pg; REST=$N-rest
PG_PORT="${PG_PORT:-55432}"; REST_PORT="${REST_PORT:-55433}"
# Persistente por defecto en la instancia principal (sobrevive a reinicios del equipo); las aisladas de pruebas
# y auditorías son efímeras. PERSIST=1|0 lo fuerza.
PERSIST="${PERSIST:-$([ "$N" = live247 ] && echo 1 || echo 0)}"
psql() { docker exec -i "$PG" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

up() {
  docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null
  if ! docker ps --format '{{.Names}}' | grep -qx "$PG"; then
    docker rm -f "$PG" >/dev/null 2>&1 || true
    if [ "$PERSIST" = 1 ]; then
      docker run -d --restart unless-stopped --name "$PG" --network "$NET" -e POSTGRES_PASSWORD=local \
        -v "$N-data:/var/lib/postgresql/data" -p 127.0.0.1:$PG_PORT:5432 postgres:17-alpine >/dev/null
    else
      docker run -d --rm --name "$PG" --network "$NET" -e POSTGRES_PASSWORD=local \
        -p 127.0.0.1:$PG_PORT:5432 postgres:17-alpine >/dev/null
    fi
    for _ in $(seq 30); do docker exec "$PG" pg_isready -U postgres -q && break; sleep 1; done
    sleep 2
  fi
  # Base nueva (sin tablas): roles, migraciones y datos de ejemplo. Una base persistente ya iniciada se conserva.
  if [ "$(docker exec "$PG" psql -U postgres -qtAc "select to_regclass('public.brands') is null")" = t ]; then
    # Simula los roles de Supabase y sus permisos por defecto ANTES de la migración,
    # para comprobar que la migración se los quita (A-001 H-14).
    psql <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
SQL
    for m in $(ls supabase/migrations/*.sql | grep -v '\.down\.sql$' | sort); do psql < "$m"; done
    psql < supabase/seed.sql
    # Rol equivalente a service_role de Supabase (ignora RLS) y usuario de PostgREST.
    psql <<'SQL'
create role authenticator login noinherit password 'local';
grant service_role, anon to authenticator;
SQL
  fi
  if ! docker ps --format '{{.Names}}' | grep -qx "$REST"; then
    docker rm -f "$REST" >/dev/null 2>&1 || true
    docker run -d $([ "$PERSIST" = 1 ] && echo "--restart unless-stopped" || echo "--rm") --name "$REST" --network "$NET" -p 127.0.0.1:$REST_PORT:3000 \
      -e PGRST_DB_URI="postgres://authenticator:local@$PG:5432/postgres" \
      -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=service_role -e PGRST_SERVER_PORT=3000 \
      public.ecr.aws/supabase/postgrest:v14.12 >/dev/null
  fi
  for _ in $(seq 40); do
    curl -sf "http://127.0.0.1:$REST_PORT/brands?select=name" >/dev/null && { echo "OK: API local en http://127.0.0.1:$REST_PORT"; return; }
    sleep 1
  done
  echo "ERROR: PostgREST no respondió"; exit 1
}

check() {
  # Los roles públicos no deben leer, escribir ni ejecutar nada (A-001 H-14).
  local fails=0
  for r in anon authenticated; do
    for q in "select 1 from orders limit 1" "insert into events(campaign_id,session_id,type) values (gen_random_uuid(),gen_random_uuid(),'view')" "select allow_submit('x',1,1)" "select purge_old_data()" "select login_reserve('x',1,1)" "select session_is_revoked(repeat('a',64))" "select * from admin_revoked_sessions" "select * from leads" "insert into leads(request_id,brand_id,email,consent_text) values (gen_random_uuid(),gen_random_uuid(),'a@b.co','autorizo xxxxxxxx')" "select * from store_suppressions" "select suppress_direct(gen_random_uuid(),null,'3001234567')" "select * from suppression_claim(1,1,gen_random_uuid())"; do
      if docker exec -i "$PG" psql -U postgres -q -c "set role $r; $q" >/dev/null 2>&1; then
        echo "FALLO: $r pudo ejecutar: $q"; fails=$((fails+1))
      fi
    done
  done
  # Objetos FUTUROS creados por postgres tampoco deben quedar abiertos (A-002).
  docker exec -i "$PG" psql -U postgres -q >/dev/null 2>&1 <<'SQL'
create table if not exists _probe_t (id bigint generated always as identity);
create or replace function _probe_f() returns int language sql as 'select 1';
SQL
  for r in anon authenticated; do
    for q in "select * from _probe_t" "select _probe_f()" "select nextval(pg_get_serial_sequence('_probe_t','id'))"; do
      if docker exec -i "$PG" psql -U postgres -q -c "set role $r; $q" >/dev/null 2>&1; then
        echo "FALLO (objeto futuro): $r pudo ejecutar: $q"; fails=$((fails+1))
      fi
    done
  done
  docker exec -i "$PG" psql -U postgres -q -c "drop table _probe_t; drop function _probe_f();" >/dev/null 2>&1
  (( fails == 0 )) && echo "OK: anon/authenticated sin acceso (30/30 denegados, incluidos objetos futuros)" || exit 1
}

down() { docker rm -f "$REST" "$PG" >/dev/null 2>&1 || true; echo "Detenida."; }
# Borra también los datos de la instancia persistente (irreversible).
wipe() { down; docker volume rm "$N-data" >/dev/null 2>&1 || true; docker network rm "$NET" >/dev/null 2>&1 || true; echo "Datos borrados."; }

case "${1:-up}" in
  up) up; check ;;
  check) check ;;
  down) down ;;
  reset) down; up; check ;; # conserva el volumen (A16-03)
  wipe) [ "${2:-}" = "--yes" ] || { echo "wipe BORRA los datos de $N y no se puede deshacer. Haz un respaldo (pg_dump) y usa: $0 wipe --yes"; exit 1; }; wipe ;;
  *) echo "Uso: $0 up|down|reset|check|wipe --yes"; exit 1 ;;
esac
