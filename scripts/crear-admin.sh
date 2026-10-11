#!/usr/bin/env bash
# Crea la contraseña del panel (/admin) y los secretos del servidor, fuera del repositorio.
# Uso: bash scripts/crear-admin.sh
set -euo pipefail
cd "$(dirname "$0")/.."

DIR="$HOME/.config/live247"
FILE="$DIR/admin.env"
mkdir -p "$DIR" && chmod 700 "$DIR"

read -rs -p "Nueva contraseña del panel (mínimo 12 caracteres): " P1; echo
read -rs -p "Repítela: " P2; echo
if [[ "$P1" != "$P2" ]]; then echo "ERROR: no coinciden. No se guardó nada."; exit 1; fi
if (( ${#P1} < 12 )); then echo "ERROR: mínimo 12 caracteres. No se guardó nada."; exit 1; fi

# La contraseña viaja por stdin (no aparece en la lista de procesos).
HASH=$(printf '%s' "$P1" | node --experimental-strip-types --no-warnings -e '
  import("./src/server/auth.ts").then(({ hashPassword }) => {
    let s = ""; process.stdin.on("data", d => s += d).on("end", () => process.stdout.write(hashPassword(s)));
  });')
unset P1 P2
SECRET=$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')
SALT=$(node -e 'process.stdout.write(require("crypto").randomBytes(16).toString("hex"))')

umask 077
printf 'ADMIN_PASSWORD_HASH=%s\nADMIN_SESSION_SECRET=%s\nIP_HASH_SALT=%s\n' "$HASH" "$SECRET" "$SALT" > "$FILE"
chmod 600 "$FILE"
echo "OK: panel configurado en $FILE. Entra en /admin con esa contraseña."
