#!/usr/bin/env bash
# Guarda las claves de Mux fuera del repositorio y verifica que funcionan.
# Uso: bash scripts/configurar-mux.sh
set -euo pipefail

DIR="$HOME/.config/live247"
FILE="$DIR/mux.env"

mkdir -p "$DIR" && chmod 700 "$DIR"

echo "Pega los datos de Mux (no se verán en pantalla)."
read -rs -p "Mux Token ID: " TOKEN_ID; echo
read -rs -p "Mux Token Secret: " TOKEN_SECRET; echo

if [[ -z "$TOKEN_ID" || -z "$TOKEN_SECRET" ]]; then
  echo "ERROR: falta algún dato. No se guardó nada."; exit 1
fi

umask 077
printf 'MUX_TOKEN_ID=%s\nMUX_TOKEN_SECRET=%s\n' "$TOKEN_ID" "$TOKEN_SECRET" > "$FILE"
chmod 600 "$FILE"
echo "Guardado en $FILE (solo tu usuario puede leerlo)."

# Verificación de solo lectura: lista como máximo 1 video. No crea ni borra nada.
CODE=$(curl -s -o /dev/null -w '%{http_code}' -m 20 \
  -u "$TOKEN_ID:$TOKEN_SECRET" "https://api.mux.com/video/v1/assets?limit=1")
unset TOKEN_ID TOKEN_SECRET

case "$CODE" in
  200) echo "OK: Mux respondió correctamente." ;;
  401) echo "ERROR 401: Token ID o Secret incorrectos. Vuelve a ejecutar el script." ;;
  403) echo "ERROR 403: el token no tiene permiso de Mux Video. Crea otro con 'Mux Video: Read y Write'." ;;
  *)   echo "No se pudo verificar (código $CODE). Revisa tu conexión." ;;
esac
