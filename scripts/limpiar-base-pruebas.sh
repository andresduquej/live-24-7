#!/usr/bin/env bash
# Antes de la suite (lo llama `npm test`; no es `pretest` porque con ignore-scripts=true npm lo salta): cierra en la base AISLADA de pruebas los envíos y las supresiones que dejaron
# corridas anteriores. Si no, se vencen a mitad de otra corrida, el ciclo los toma primero (por next_at) y deja sin
# turno a los pedidos de la prueba (L-26, L-31). Solo actúa con TEST_PG_CONTAINER=live247t-pg; nunca toca live247.
set -euo pipefail
if [ "${TEST_PG_CONTAINER:-}" != "live247t-pg" ]; then
  echo "limpiar-base-pruebas: sin TEST_PG_CONTAINER=live247t-pg no se toca nada"
  exit 0
fi
docker exec -i live247t-pg psql -U postgres -qtA -v ON_ERROR_STOP=1 <<'SQL'
with a as (
  update store_outbox set done_at = now(), locked_until = null, locked_by = null, last_error = 'limpieza de corridas anteriores'
   where done_at is null and created_at < now() - interval '5 seconds'
  returning 1
), b as (
  update store_suppressions set state = 'fallido', locked_until = null, locked_by = null, last_error = 'limpieza de corridas anteriores'
   where state = 'pendiente' and created_at < now() - interval '5 seconds'
  returning 1
)
select 'limpiar-base-pruebas: cerrados ' || (select count(*) from a) || ' envíos y ' || (select count(*) from b) || ' supresiones de corridas anteriores';
SQL
