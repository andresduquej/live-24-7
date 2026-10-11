#!/usr/bin/env bash
# Base de datos local para pruebas: Postgres 17 + PostgREST 14.12 (mismas piezas que Supabase).
# Uso: bash scripts/db-local.sh up | down | reset
# Solo local (127.0.0.1). No toca el proyecto de Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."

NET=live247-net; PG=live247-pg; REST=live247-rest
PG_PORT=55432; REST_PORT=55433
psql() { docker exec -i "$PG" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

up() {
  docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null
  if ! docker ps --format '{{.Names}}' | grep -qx "$PG"; then
    docker run -d --rm --name "$PG" --network "$NET" -e POSTGRES_PASSWORD=local \
      -p 127.0.0.1:$PG_PORT:5432 postgres:17-alpine >/dev/null
    for _ in $(seq 30); do docker exec "$PG" pg_isready -U postgres -q && break; sleep 1; done
    sleep 2
    psql < supabase/migrations/20261010000001_init.sql
    psql < supabase/seed.sql
    # Rol equivalente a service_role de Supabase (ignora RLS) y usuario de PostgREST.
    psql <<'SQL'
create role svc_test nologin bypassrls;
grant usage on schema public to svc_test;
grant all on all tables in schema public to svc_test;
grant usage on all sequences in schema public to svc_test;
create role authenticator login noinherit password 'local';
grant svc_test to authenticator;
SQL
  fi
  if ! docker ps --format '{{.Names}}' | grep -qx "$REST"; then
    docker run -d --rm --name "$REST" --network "$NET" -p 127.0.0.1:$REST_PORT:3000 \
      -e PGRST_DB_URI="postgres://authenticator:local@$PG:5432/postgres" \
      -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=svc_test -e PGRST_SERVER_PORT=3000 \
      public.ecr.aws/supabase/postgrest:v14.12 >/dev/null
  fi
  for _ in $(seq 40); do
    curl -sf "http://127.0.0.1:$REST_PORT/brands?select=name" >/dev/null && { echo "OK: API local en http://127.0.0.1:$REST_PORT"; return; }
    sleep 1
  done
  echo "ERROR: PostgREST no respondió"; exit 1
}

down() { docker rm -f "$REST" "$PG" >/dev/null 2>&1 || true; echo "Detenida."; }

case "${1:-up}" in
  up) up ;;
  down) down ;;
  reset) down; up ;;
  *) echo "Uso: $0 up|down|reset"; exit 1 ;;
esac
