#!/usr/bin/env bash
# FASE P: scripts/install-standalone.sh
#
# Prepares a checkout (this repo, or an extracted npm run package:standalone
# output) to run the standalone server. Never asks for secrets
# interactively, never installs Cloudflare or Wrangler, never uses sudo.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

echo "=== FASE P: BetPro AI standalone installer ==="
echo "repo root: $REPO_ROOT"
echo

# 1. Node >=22
if ! command -v node >/dev/null 2>&1; then
  echo "FAIL: node not found on PATH. Install Node >=22 (https://nodejs.org) and re-run this script." >&2
  exit 1
fi
NODE_MAJOR="$(node -e 'console.log(process.versions.node.split(".")[0])')"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "FAIL: Node >=22 required, found $(node -v)." >&2
  exit 1
fi
echo "PASS: Node $(node -v) found"

# 2. Create directories.
mkdir -p data backups
echo "PASS: data/ and backups/ directories ready"

# 3. Check permissions - the process must be able to write to data/ and backups/.
if [ ! -w data ] || [ ! -w backups ]; then
  echo "FAIL: data/ or backups/ is not writable by the current user ($(whoami))." >&2
  echo "      Fix permissions yourself - this installer never runs sudo automatically." >&2
  exit 1
fi
echo "PASS: data/ and backups/ are writable"

# 4. NEVER ask for secrets interactively - just point at the template.
if [ ! -f .env ]; then
  if [ -f .env.example ]; then
    cp .env.example .env
    echo "PASS: created .env from .env.example (fill in real values yourself - this script never asks for secrets)"
  else
    echo "WARN: .env.example not found - create .env by hand before starting the server."
  fi
else
  echo "PASS: .env already exists - left untouched"
fi

# 5/6. NEVER install Cloudflare or Wrangler. Explicit assertion this
# installer does not and will not do that, for auditability.
echo "PASS: no Cloudflare account, Wrangler, or any npm package is installed by this script (the standalone server needs zero runtime dependencies)"

# 7. Prepare the DB - just ensure the path is resolvable; the server
# creates the SQLite file itself on first start. Nothing to do here beyond
# the directory already created in step 2.
echo "PASS: database will be created automatically at data/betpro-standalone.sqlite on first start (or restore a backup there first - see docs/STANDALONE_PRODUCTION.md)"

# 8. Run config:check (informational - does not block installation, since
# scanReady legitimately being false at install time is expected).
echo
echo "--- running npm run config:check ---"
set +e
node scripts/config-check.mjs
CONFIG_CHECK_STATUS=$?
set -e
echo "--- end config:check ---"
echo

# 9. Show the exact start command.
echo "=== Install complete ==="
echo
echo "Start BetPro AI standalone with:"
echo
echo "    npm run start:standalone"
echo "    # or: ./scripts/start-standalone.sh"
echo "    # or: docker build -t betpro-standalone . && docker run -p 8787:8787 --env-file .env -v \$(pwd)/data:/app/data betpro-standalone"
echo
echo "For real 24/7 unattended operation (auto-restart on crash/reboot, a local scan-now"
echo "trigger replacing Cloudflare's old cron, daily backups, a health watchdog) run:"
echo
echo "    node scripts/generate-systemd-units.mjs"
echo
echo "which prints the exact (never auto-run) sudo commands to install it. See docs/SELF_HOSTED_24_7.md."
echo
if [ "$CONFIG_CHECK_STATUS" -ne 0 ]; then
  echo "NOTE: config:check reported missing required configuration (see above) - edit .env before starting."
fi
