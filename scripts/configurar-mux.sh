#!/usr/bin/env bash
# Guarda las claves de un Access Token de Mux fuera del repositorio y verifica que funcionan.
# Uso: bash scripts/configurar-mux.sh
set -euo pipefail

DIR="$HOME/.config/live247"
FILE="$DIR/mux.env"
mkdir -p "$DIR" && chmod 700 "$DIR"

# Quita secuencias de escape (flechas, colores) y espacios que se cuelan al pegar.
limpiar() { printf '%s' "$1" | sed -E 's/\x1b\[[0-9;]*[A-Za-z]//g' | tr -d '[:space:][:cntrl:]'; }

echo "Pega los datos del ACCESS TOKEN de Mux (Settings → Access Tokens)."
echo "Pega con Ctrl+Shift+V y pulsa Enter. No uses las flechas. No se verá nada al pegar."
read -rs -p "Access Token ID: " RAW_ID; echo
read -rs -p "Secret Key: " RAW_SECRET; echo
TOKEN_ID=$(limpiar "$RAW_ID"); TOKEN_SECRET=$(limpiar "$RAW_SECRET"); unset RAW_ID RAW_SECRET

echo "Recibido: ID de ${#TOKEN_ID} caracteres, Secret de ${#TOKEN_SECRET} caracteres."
if [[ -z "$TOKEN_ID" || -z "$TOKEN_SECRET" ]]; then
  echo "ERROR: falta algún dato. No se guardó nada."; exit 1
fi
if (( ${#TOKEN_SECRET} > 200 )); then
  echo "ERROR: ese Secret es demasiado largo: parece una SIGNING KEY, no un Access Token."
  echo "Ve a Settings → Access Tokens → Generate new token (Mux Video: Read y Write)."
  echo "No se guardó nada."; exit 1
fi
if [[ ! "$TOKEN_ID" =~ ^[A-Za-z0-9-]+$ || ! "$TOKEN_SECRET" =~ ^[A-Za-z0-9+/=_-]+$ ]]; then
  echo "ERROR: hay caracteres extraños en lo pegado. Vuelve a intentarlo. No se guardó nada."; exit 1
fi

# Verificación de solo lectura ANTES de guardar: lista como máximo 1 video.
# Las claves van por stdin (-K -), no como argumentos visibles en `ps` (A-001 H-15).
CODE=$(printf 'user = "%s:%s"\n' "$TOKEN_ID" "$TOKEN_SECRET" | curl -s -o /dev/null -w '%{http_code}' -m 20 \
  -K - "https://api.mux.com/video/v1/assets?limit=1" || true)

case "$CODE" in
  200)
    umask 077
    printf 'MUX_TOKEN_ID=%s\nMUX_TOKEN_SECRET=%s\n' "$TOKEN_ID" "$TOKEN_SECRET" > "$FILE"
    chmod 600 "$FILE"
    echo "OK: Mux respondió correctamente. Guardado en $FILE (solo tu usuario puede leerlo)." ;;
  401) echo "ERROR 401: Mux no reconoce ese ID/Secret. No se guardó nada." ;;
  403) echo "ERROR 403: el token no tiene permiso de Mux Video. No se guardó nada." ;;
  *)   echo "No se pudo verificar (código $CODE). Revisa tu conexión. No se guardó nada." ;;
esac
unset TOKEN_ID TOKEN_SECRET
