#!/usr/bin/env bash
# Guarda las claves de Supabase fuera del repositorio y verifica que funcionan.
# Uso: bash scripts/configurar-supabase.sh
set -euo pipefail

DIR="$HOME/.config/live247"
FILE="$DIR/supabase.env"
mkdir -p "$DIR" && chmod 700 "$DIR"

limpiar() { printf '%s' "$1" | sed -E 's/\x1b\[[0-9;]*[A-Za-z]//g' | tr -d '[:space:][:cntrl:]'; }

echo "Datos en Supabase: Project Settings → API (o 'Connect')."
echo "Pega con Ctrl+Shift+V y pulsa Enter. No uses las flechas."
read -r  -p "Project URL (https://xxxx.supabase.co): " RAW_URL
read -rs -p "Publishable key (o anon public): " RAW_PUB; echo
read -rs -p "Secret key (o service_role) — se oculta: " RAW_SEC; echo
URL=$(limpiar "$RAW_URL"); URL=${URL%/}; PUB=$(limpiar "$RAW_PUB"); SEC=$(limpiar "$RAW_SEC")
unset RAW_URL RAW_PUB RAW_SEC

echo "Recibido: URL ${URL}, publishable de ${#PUB} caracteres, secret de ${#SEC} caracteres."
if [[ ! "$URL" =~ ^https://[a-z0-9]{20}\.supabase\.co$ ]]; then
  echo "ERROR: la URL debe ser como https://abcdefghijklmnopqrst.supabase.co. No se guardó nada."; exit 1
fi
if [[ -z "$PUB" || -z "$SEC" ]]; then echo "ERROR: falta una clave. No se guardó nada."; exit 1; fi
if [[ ! "$PUB" =~ ^[A-Za-z0-9._-]+$ || ! "$SEC" =~ ^[A-Za-z0-9._-]+$ ]]; then echo "ERROR: caracteres extraños en las claves. No se guardó nada."; exit 1; fi
if [[ "$PUB" == "$SEC" ]]; then echo "ERROR: pegaste la misma clave dos veces. No se guardó nada."; exit 1; fi
if [[ "$SEC" == sb_publishable_* || "$PUB" == sb_secret_* ]]; then
  echo "ERROR: las claves están invertidas. No se guardó nada."; exit 1
fi

# Verificación de solo lectura antes de guardar.
# Las claves van por stdin (-K -), no como argumentos visibles en `ps` (A-001 H-15).
C_PUB=$(printf 'header = "apikey: %s"\n' "$PUB" | curl -s -o /dev/null -w '%{http_code}' -m 20 -K - "$URL/auth/v1/settings" || true)
C_SEC=$(printf 'header = "apikey: %s"\n' "$SEC" | curl -s -o /dev/null -w '%{http_code}' -m 20 -K - "$URL/rest/v1/" || true)
echo "Verificación: publishable → $C_PUB, secret → $C_SEC"

if [[ "$C_PUB" == 200 && "$C_SEC" == 200 ]]; then
  umask 077
  printf 'NEXT_PUBLIC_SUPABASE_URL=%s\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=%s\nSUPABASE_SECRET_KEY=%s\n' "$URL" "$PUB" "$SEC" > "$FILE"
  chmod 600 "$FILE"
  echo "OK: Supabase respondió correctamente. Guardado en $FILE (solo tu usuario puede leerlo)."
else
  echo "ERROR: Supabase no aceptó alguna clave (401 = clave incorrecta). No se guardó nada."
fi
unset PUB SEC
