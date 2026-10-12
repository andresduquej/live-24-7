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
C=live247-supa-ensayo-$(openssl rand -hex 4)   # A21-04: nombre al azar; solo se borra este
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

[ "$(docker context show)" = "default" ] && [ -z "${DOCKER_HOST:-}" ] || { echo "❌ Docker no es el local de este equipo (contexto $(docker context show)): no se ejecuta"; exit 1; }
docker run -d --label live247.ensayo=1 --name $C -e POSTGRES_PASSWORD="$(openssl rand -hex 16)" -e JWT_SECRET="$(openssl rand -hex 32)" "$IMG" >/dev/null
trap 'docker rm -f $C >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 60); do docker exec $C pg_isready -U postgres -h localhost >/dev/null 2>&1 && break; sleep 2; done
sleep 5
q() { docker exec $C psql -U postgres -h localhost -d postgres -qtAc "$1"; }
run() { docker exec -i $C psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -q < "$1" > /dev/null 2>&1 || { echo "❌ falló $1"; docker exec -i $C psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -q < "$1" 2>&1 | grep -E "ERROR" | head -3; exit 1; }; }
count() { echo "$(q "select count(*) from pg_tables where schemaname = 'public'")/$(q "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and not exists (select 1 from pg_depend e where e.classid = 'pg_proc'::regclass and e.objid = p.oid and e.deptype = 'e')")"; }

echo "Postgres de Supabase $(q 'show server_version') · postgres superusuario: $(q "select rolsuper from pg_roles where rolname = current_user")"
run "$UP"; A=$(count); echo "1) subir: tablas/funciones = $A"
{
  echo "-- Live 24-7 · quita TODO lo que crea esquema-completo.sql en una base NUEVA (plan de recuperación de P-15)."
  echo "-- Generado por scripts/esquema-real.sh del catálogo tras aplicar esquema-completo.sql (versión $HEAD)."
  echo "-- Solo con autorización de Andrés: borra las tablas de Live y sus datos. No toca extensiones, otros esquemas (auth, storage) ni nada ajeno: si lo hay, se niega."
  echo "begin;"
  TABLES=$(q "select string_agg(quote_literal(tablename), ',' order by tablename) from pg_tables where schemaname = 'public'")
  echo "-- Guarda (A21-03): si en public hay una tabla o vista que no es de Live, no se borra nada."
  echo "do \$\$"
  echo "declare extra text;"
  echo "begin"
  echo "  select string_agg(c.relname, ', ' order by c.relname) into extra from pg_class c join pg_namespace n on n.oid = c.relnamespace"
  echo "   where n.nspname = 'public' and c.relkind in ('r','p','v','m','f') and c.relname not in ($TABLES);"
  echo "  if extra is not null then raise exception 'esquema-quitar: hay objetos ajenos a Live en public (%): no se borra nada', extra; end if;"
  echo "end \$\$;"
  echo "-- Sin cascade: si algo ajeno depende de estas tablas o funciones, falla y no se borra nada."
  echo "-- Orden por dependencias (del catálogo): funciones que usan el tipo de una tabla → tablas → el resto de funciones."
  ROWFN="exists (select 1 from pg_depend d join pg_type t on t.oid = d.refobjid where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.refclassid = 'pg_type'::regclass and t.typnamespace = 'public'::regnamespace)"
  q "select coalesce('drop function if exists ' || string_agg(format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid)), ', ' order by p.proname, pg_get_function_identity_arguments(p.oid)) || ';', '') from pg_proc p where p.pronamespace = 'public'::regnamespace and $ROWFN and not exists (select 1 from pg_depend e where e.classid = 'pg_proc'::regclass and e.objid = p.oid and e.deptype = 'e')" | grep -v '^$' || true
  q "select 'drop table if exists ' || string_agg(format('public.%I', tablename), ', ' order by tablename) || ';' from pg_tables where schemaname = 'public'"
  q "select coalesce('drop function if exists ' || string_agg(format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid)), ', ' order by p.proname, pg_get_function_identity_arguments(p.oid)) || ';', '') from pg_proc p where p.pronamespace = 'public'::regnamespace and not $ROWFN and not exists (select 1 from pg_depend e where e.classid = 'pg_proc'::regclass and e.objid = p.oid and e.deptype = 'e')" | grep -v '^$' || true
  q "select coalesce('drop type if exists ' || string_agg(format('public.%I', t.typname), ', ') || ';', '') from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typtype in ('e','d')" | grep -v '^$' || true
  echo "notify pgrst, 'reload schema';"
  echo "commit;"
} > "$DOWN"
# A21-03 · control: con algo ajeno a Live en public (una tabla y una vista sobre orders), quitar debe negarse sin borrar nada.
q "create table public.ajena_ctl (id int); create view public.ajena_v as select id from public.orders;" >/dev/null
if docker exec -i $C psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -q < "$DOWN" > /dev/null 2>&1; then CTL="borró"; else CTL="se negó"; fi
CTL_LEFT="$(count) · ajenas: $(q "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in ('ajena_ctl','ajena_v')")"
echo "control con objetos ajenos: quitar $CTL · quedan $CTL_LEFT"
[ "$CTL" = "se negó" ] && [ "$CTL_LEFT" = "$(( ${A%/*} + 1 ))/${A#*/} · ajenas: 2" ] || { echo "❌ esquema-quitar.sql no respeta lo ajeno (A21-03)"; exit 1; }   # +1: la tabla ajena de control
q "drop view public.ajena_v; drop table public.ajena_ctl;" >/dev/null
run "$DOWN"; B=$(count); echo "2) quitar: tablas/funciones = $B · pgcrypto: $(q "select count(*) from pg_extension where extname = 'pgcrypto'")"
run "$UP"; A2=$(count); echo "3) subir otra vez: tablas/funciones = $A2"
L=$(docker exec live247-pg psql -U postgres -qtAc "select string_agg(tablename, ',' order by tablename) from pg_tables where schemaname = 'public'" 2>/dev/null || echo "?")
R=$(q "select string_agg(tablename, ',' order by tablename) from pg_tables where schemaname = 'public'")
ANON=$(q "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and p.prorettype <> 'trigger'::regtype")
TABS=$(q "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p') and has_table_privilege('anon', c.oid, 'select')")
NV=$(q "select coalesce(string_agg(conname, ',' order by conname), '') from pg_constraint c join pg_namespace n on n.oid = c.connamespace where n.nspname = 'public' and not c.convalidated")
echo "anon: funciones ejecutables $ANON · tablas legibles $TABS · restricciones sin validar: ${NV:-ninguna} (permitida: orders_consent_check, migración 6)"
# A21-05: inventario completo (columnas, funciones, triggers, restricciones, índices) igual al de live247.
INV="select coalesce(string_agg(x, E'\\n' order by x), '') from (
  select 'col ' || table_name || '.' || column_name || ':' || data_type as x from information_schema.columns where table_schema = 'public'
  union all select 'fn ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and not exists (select 1 from pg_depend e where e.classid = 'pg_proc'::regclass and e.objid = p.oid and e.deptype = 'e')
  union all select 'tg ' || c.relname || '.' || t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal
  union all select 'ck ' || c.relname || '.' || k.conname from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public'
  union all select 'ix ' || indexname from pg_indexes where schemaname = 'public') s"
LI=$(mktemp); RI=$(mktemp); trap 'docker rm -f $C >/dev/null 2>&1 || true; rm -f $LI $RI' EXIT
docker exec live247-pg psql -U postgres -qtAc "$INV" > $LI 2>/dev/null || echo "(live247 no disponible)" > $LI
q "$INV" > $RI
if diff -q $LI $RI >/dev/null; then INVOK=1; echo "inventario: $(wc -l < $RI) objetos, igual a live247"; else INVOK=0; echo "inventario distinto de live247 (< live247, > ensayo):"; diff $LI $RI | grep '^[<>]' | head -20; fi
if [ "$A" = "$A2" ] && [ "$B" = "0/0" ] && [ "$L" = "$R" ] && [ "$ANON" = "0" ] && [ "$TABS" = "0" ] && [ "${NV:-}" = "orders_consent_check" ] && [ "$INVOK" = "1" ]; then
  echo "✅ esquema-completo.sql ($(stat -c %s "$UP") bytes) y esquema-quitar.sql probados; mismas tablas que live247"
else
  echo "❌ no coincide: subir=$A quitar=$B subir2=$A2 · anon=$ANON/$TABS · sin validar=[${NV:-}] · inventario=$INVOK"; exit 1
fi
