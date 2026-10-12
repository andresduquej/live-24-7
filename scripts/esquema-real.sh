#!/usr/bin/env bash
# Prepara la base REAL nueva (P-15) a partir de supabase/migrations y lo prueba antes de entregarlo:
#   supabase/esquema-completo.sql  todas las migraciones de subida, en orden y en UNA transacción
#   supabase/esquema-quitar.sql    borra solo lo que crea Live (tablas, funciones, tipos), generado del catálogo
# Prueba en el Postgres de Supabase como `postgres` sin superusuario (igual que el SQL Editor):
#   subir → quitar (debe quedar vacío y sin tocar extensiones) → subir otra vez (mismas tablas que live247).
# Uso: bash scripts/esquema-real.sh      (no toca live247, live247t ni Supabase real; usa un contenedor desechable)
set -euo pipefail
cd "$(dirname "$0")/.."
IMG=${SUPABASE_PG_IMAGE:-public.ecr.aws/supabase/postgres:17.6.1.132}
C=live247-supa-ensayo
UP=supabase/esquema-completo.sql
DOWN=supabase/esquema-quitar.sql
HEAD=$(git rev-parse --short HEAD)
mapfile -t UPS < <(ls supabase/migrations/*.sql | grep -v '\.down\.sql$' | sort)
FIRST=$(basename "${UPS[0]}"); LAST=$(basename "${UPS[-1]}")

{
  echo "-- Live 24-7 · esquema completo para una base NUEVA (Supabase real, P-15)."
  echo "-- Generado por scripts/esquema-real.sh desde supabase/migrations ($FIRST … $LAST, ${#UPS[@]} migraciones), versión $HEAD. NO editar a mano."
  echo "-- Cómo: Supabase → SQL Editor → New query → pegar todo → Run."
  echo "-- Todo va en UNA transacción: si algo falla, no queda nada a medias."
  echo "begin;"
  for f in "${UPS[@]}"; do echo; echo "-- ===== $(basename "$f") ====="; cat "$f"; done
  echo
  echo "notify pgrst, 'reload schema';"
  echo "commit;"
} > "$UP"

docker rm -f $C >/dev/null 2>&1 || true
docker run -d --name $C -e POSTGRES_PASSWORD="$(openssl rand -hex 16)" -e JWT_SECRET="$(openssl rand -hex 32)" "$IMG" >/dev/null
trap 'docker rm -f $C >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 60); do docker exec $C pg_isready -U postgres -h localhost >/dev/null 2>&1 && break; sleep 2; done
sleep 5
q() { docker exec $C psql -U postgres -h localhost -d postgres -qtAc "$1"; }
run() { docker exec -i $C psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -q < "$1" > /dev/null 2>&1 || { echo "❌ falló $1"; docker exec -i $C psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -q < "$1" 2>&1 | grep -E "ERROR" | head -3; exit 1; }; }
count() { echo "$(q "select count(*) from pg_tables where schemaname = 'public'")/$(q "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'")"; }

echo "Postgres de Supabase $(q 'show server_version') · postgres superusuario: $(q "select rolsuper from pg_roles where rolname = current_user")"
run "$UP"; A=$(count); echo "1) subir: tablas/funciones = $A"
{
  echo "-- Live 24-7 · quita TODO lo que crea esquema-completo.sql en una base NUEVA (plan de recuperación de P-15)."
  echo "-- Generado por scripts/esquema-real.sh del catálogo tras aplicar esquema-completo.sql (versión $HEAD)."
  echo "-- Solo con autorización de Andrés: borra las tablas de Live y sus datos. No toca extensiones ni otros esquemas (auth, storage)."
  echo "begin;"
  q "select string_agg(format('drop table if exists public.%I cascade;', tablename), E'\n' order by tablename) from pg_tables where schemaname = 'public'"
  q "select string_agg(format('drop function if exists public.%I(%s) cascade;', p.proname, pg_get_function_identity_arguments(p.oid)), E'\n' order by p.proname, pg_get_function_identity_arguments(p.oid)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'"
  q "select coalesce(string_agg(format('drop type if exists public.%I cascade;', t.typname), E'\n'), '') from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typtype in ('e','d')" | grep -v '^$' || true
  echo "notify pgrst, 'reload schema';"
  echo "commit;"
} > "$DOWN"
run "$DOWN"; B=$(count); echo "2) quitar: tablas/funciones = $B · pgcrypto: $(q "select count(*) from pg_extension where extname = 'pgcrypto'")"
run "$UP"; A2=$(count); echo "3) subir otra vez: tablas/funciones = $A2"
L=$(docker exec live247-pg psql -U postgres -qtAc "select string_agg(tablename, ',' order by tablename) from pg_tables where schemaname = 'public'" 2>/dev/null || echo "?")
R=$(q "select string_agg(tablename, ',' order by tablename) from pg_tables where schemaname = 'public'")
ANON=$(q "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and p.prorettype <> 'trigger'::regtype")
TABS=$(q "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p') and has_table_privilege('anon', c.oid, 'select')")
echo "anon: funciones ejecutables $ANON · tablas legibles $TABS · restricciones sin validar: $(q "select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace where n.nspname = 'public' and not c.convalidated")"
if [ "$A" = "$A2" ] && [ "$B" = "0/0" ] && [ "$L" = "$R" ]; then
  echo "✅ esquema-completo.sql ($(stat -c %s "$UP") bytes) y esquema-quitar.sql probados; mismas tablas que live247"
else
  echo "❌ no coincide: subir=$A quitar=$B subir2=$A2 · live247=[$L] ensayo=[$R]"; exit 1
fi
