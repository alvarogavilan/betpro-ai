#!/bin/bash
set -u

REPO="/Users/alvaro/betpro-ai"
STATE_DIR="$REPO/.betpro-mac-node"
LOG="$STATE_DIR/heartbeat.log"
STATUS="$STATE_DIR/status.txt"
ALERTS="$STATE_DIR/alerts.log"

mkdir -p "$STATE_DIR"
cd "$REPO" || exit 1

NOW="$(date '+%Y-%m-%d %H:%M:%S %z')"
HOST="$(hostname)"
MACOS="$(sw_vers -productVersion 2>/dev/null || echo unknown)"
ARCH="$(uname -m 2>/dev/null || echo unknown)"
NODE="$(node --version 2>/dev/null || echo unavailable)"
NPM="$(npm --version 2>/dev/null || echo unavailable)"
BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
HEAD_BEFORE="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
DISK_FREE_KB="$(df -k "$REPO" 2>/dev/null | awk 'NR==2 {print $4}')"
LOAD="$(uptime 2>/dev/null | sed 's/.*load averages*: //')"

FETCH_STATUS="ok"
git fetch origin main >/dev/null 2>&1 || FETCH_STATUS="failed"
ORIGIN="$(git rev-parse origin/main 2>/dev/null || echo unknown)"
DIRTY="$(git status --porcelain --untracked-files=normal 2>/dev/null | wc -l | tr -d ' ')"
SYNC_ACTION="none"

# Fast-forward only when the checkout is clean and on main. Never overwrite local work.
if [ "$FETCH_STATUS" = "ok" ] && [ "$BRANCH" = "main" ] && [ "$DIRTY" = "0" ] && [ "$HEAD_BEFORE" != "$ORIGIN" ]; then
  if git merge --ff-only origin/main >/dev/null 2>&1; then
    SYNC_ACTION="fast_forwarded"
  else
    SYNC_ACTION="ff_failed"
  fi
fi

HEAD="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
DIRTY="$(git status --porcelain --untracked-files=normal 2>/dev/null | wc -l | tr -d ' ')"
DIFF_CHECK="ok"
git diff --check >/dev/null 2>&1 || DIFF_CHECK="failed"
SHELL_CHECK="ok"
for f in ops/*.sh; do
  [ -f "$f" ] || continue
  /bin/bash -n "$f" >/dev/null 2>&1 || SHELL_CHECK="failed"
done

HEALTH="ok"
[ "$FETCH_STATUS" = "ok" ] || HEALTH="degraded"
[ "$DIFF_CHECK" = "ok" ] || HEALTH="degraded"
[ "$SHELL_CHECK" = "ok" ] || HEALTH="degraded"

cat > "$STATUS" <<EOF
BETPRO_MAC_NODE=1
timestamp=$NOW
health=$HEALTH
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
sync_action=$SYNC_ACTION
diff_check=$DIFF_CHECK
shell_check=$SHELL_CHECK
disk_free_kb=$DISK_FREE_KB
load=$LOAD
EOF

echo "$NOW health=$HEALTH fetch=$FETCH_STATUS sync=$SYNC_ACTION branch=$BRANCH dirty=$DIRTY head=$HEAD origin=$ORIGIN disk_free_kb=$DISK_FREE_KB load=$LOAD" >> "$LOG"

if [ "$HEALTH" != "ok" ] || [ "$SYNC_ACTION" = "ff_failed" ]; then
  echo "$NOW health=$HEALTH fetch=$FETCH_STATUS sync=$SYNC_ACTION dirty=$DIRTY diff=$DIFF_CHECK shell=$SHELL_CHECK" >> "$ALERTS"
fi

# Keep runtime files small on the legacy 120 GB SSD.
for file in "$LOG" "$ALERTS" "$STATE_DIR/launchd.out.log" "$STATE_DIR/launchd.err.log"; do
  if [ -f "$file" ]; then
    tail -n 500 "$file" > "$file.tmp" && mv "$file.tmp" "$file"
  fi
done

exit 0
