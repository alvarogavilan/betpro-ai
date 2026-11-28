#!/usr/bin/env bash
# Actualización automática (la lanza el temporizador betpro-update cada noche).
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"
before="$(git -c safe.directory="$REPO" rev-parse HEAD)"
git -c safe.directory="$REPO" pull --ff-only -q
chown -R betpro:betpro "$REPO"
if [ "$before" != "$(git -c safe.directory="$REPO" rev-parse HEAD)" ]; then
  systemctl restart betpro-radar
  echo "Radar actualizado y reiniciado"
else
  echo "Sin cambios"
fi
