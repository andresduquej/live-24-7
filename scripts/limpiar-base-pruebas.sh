#!/usr/bin/env bash
# Antes de la suite (lo llama `npm test`; no es `pretest` porque con ignore-scripts=true npm lo salta): cierra en la base AISLADA de pruebas los envíos y las supresiones que dejaron
# corridas anteriores. Si no, se vencen a mitad de otra corrida, el ciclo los toma primero (por next_at) y deja sin
# turno a los pedidos de la prueba (L-26, L-31). Solo actúa con TEST_PG_CONTAINER=live247t-pg; nunca toca live247.
set -euo pipefail
if [ "${TEST_PG_CONTAINER:-}" != "live247t-pg" ] || [ "${TEST_REST_URL:-}" != "http://127.0.0.1:55483" ]; then
  echo "limpiar-base-pruebas: exige live247t-pg + REST local 127.0.0.1:55483; no se toca nada"
  exit 0
fi
if [ "$(docker context show)" != "default" ] || [ -n "${DOCKER_HOST:-}" ]; then
  echo "limpiar-base-pruebas: Docker no es el local por defecto; no se toca nada"
  exit 1
fi
port="$(docker inspect live247t-pg --format '{{(index (index .HostConfig.PortBindings "5432/tcp") 0).HostPort}}' 2>/dev/null || true)"
[ "$port" = "55482" ] || { echo "limpiar-base-pruebas: live247t-pg no publica 55482; no se toca nada"; exit 1; }
docker exec -i live247t-pg psql -U postgres -qtA -v ON_ERROR_STOP=1 <<'SQL'
with a as (
  update store_outbox set done_at = now(), locked_until = null, locked_by = null, last_error = 'limpieza de corridas anteriores'
   where done_at is null and created_at < now() - interval '5 seconds' and (locked_until is null or locked_until < now())
  returning 1
), b as (
  update store_suppressions set state = 'fallido', locked_until = null, locked_by = null, last_error = 'limpieza de corridas anteriores'
   where state = 'pendiente' and created_at < now() - interval '5 seconds' and (locked_until is null or locked_until < now())
  returning 1
)
select 'limpiar-base-pruebas: cerrados ' || (select count(*) from a) || ' envíos y ' || (select count(*) from b) || ' supresiones de corridas anteriores';
SQL
