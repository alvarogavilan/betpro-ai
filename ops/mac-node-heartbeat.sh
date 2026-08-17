#!/bin/bash
set -u

REPO="/Users/alvaro/betpro-ai"
STATE_DIR="$REPO/.betpro-mac-node"
LOG="$STATE_DIR/heartbeat.log"
STATUS="$STATE_DIR/status.txt"

mkdir -p "$STATE_DIR"
cd "$REPO" || exit 1

NOW="$(date '+%Y-%m-%d %H:%M:%S %z')"
HOST="$(hostname)"
MACOS="$(sw_vers -productVersion 2>/dev/null || echo unknown)"
ARCH="$(uname -m 2>/dev/null || echo unknown)"
NODE="$(node --version 2>/dev/null || echo unavailable)"
NPM="$(npm --version 2>/dev/null || echo unavailable)"
BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
HEAD="$(git rev-parse HEAD 2>/dev/null || echo unknown)"

FETCH_STATUS="ok"
git fetch origin main >/dev/null 2>&1 || FETCH_STATUS="failed"
ORIGIN="$(git rev-parse origin/main 2>/dev/null || echo unknown)"
DIRTY="$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')"

cat > "$STATUS" <<EOF
BETPRO_MAC_NODE=1
timestamp=$NOW
host=$HOST
macos=$MACOS
arch=$ARCH
node=$NODE
npm=$NPM
branch=$BRANCH
head=$HEAD
origin_main=$ORIGIN
dirty_files=$DIRTY
fetch=$FETCH_STATUS
EOF

echo "$NOW fetch=$FETCH_STATUS branch=$BRANCH dirty=$DIRTY head=$HEAD origin=$ORIGIN" >> "$LOG"

# Keep the log small on the 120 GB legacy SSD.
if [ -f "$LOG" ]; then
  tail -n 500 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fi

exit 0
