#!/usr/bin/env bash
# Start BetPro AI's standalone, Cloudflare-independent server.
# No Wrangler, no Cloudflare account, no GitHub Actions involved.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [ -z "${BETPRO_ADMIN_TOKEN:-}" ]; then
  echo "ERROR: BETPRO_ADMIN_TOKEN is not set. Copy .env.example to .env and fill it in, or export it." >&2
  exit 1
fi

mkdir -p "$(dirname "${BETPRO_SQLITE_PATH:-./data/betpro-standalone.sqlite}")"

echo "Starting BetPro AI standalone server (Cloudflare NOT required)..."
exec node src/standalone/server.js
