#!/usr/bin/env bash
# Inicia la app cargando los secretos desde ~/.config/live247 sin copiarlos al proyecto.
# Uso: bash scripts/iniciar.sh            → producción local (requiere `npm run build`)
#      bash scripts/iniciar.sh dev        → modo desarrollo
#      LIVE_SIN_SUPABASE=1 bash scripts/iniciar.sh   → datos en memoria (demo)
set -euo pipefail
cd "$(dirname "$0")/.."

DIR="$HOME/.config/live247"
ARGS=()
for f in admin.env supabase.env; do
  if [[ "$f" == supabase.env && "${LIVE_SIN_SUPABASE:-}" == 1 ]]; then continue; fi
  [[ -f "$DIR/$f" ]] && ARGS+=("--env-file=$DIR/$f")
done
if [[ "${LIVE_SIN_SUPABASE:-}" == 1 ]]; then export ALLOW_MEMORY_STORE=1; fi
# Este script solo escucha en 127.0.0.1 (HTTP local): la cookie del panel no puede ser Secure aquí.
# En producción (HTTPS detrás de proxy) la app la marca Secure siempre (ver login/route.ts).
export INSECURE_COOKIES="${INSECURE_COOKIES:-1}"

MODE="${1:-start}"
PORT="${PORT:-3247}"
exec node "${ARGS[@]}" node_modules/next/dist/bin/next "$MODE" -H 127.0.0.1 -p "$PORT"
