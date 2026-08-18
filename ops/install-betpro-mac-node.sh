#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$SCRIPT_DIR/.." && pwd)"
STATE="$HOME/.betpro-ai-runtime"
PLIST="$HOME/Library/LaunchAgents/com.betpro.macnode.plist"
HEARTBEAT="$REPO/ops/betpro-mac-heartbeat.sh"

mkdir -p "$STATE" "$HOME/Library/LaunchAgents"
chmod 700 "$STATE"
[ -f "$STATE/env" ] || { printf '# Local-only BetPro secrets. Never commit this file.\n# BETPRO_WORKER_BASE_URL=https://betpro-ai-os-dev.k8mwkbp68y.workers.dev\n# BETPRO_ADMIN_TOKEN=\n' > "$STATE/env"; chmod 600 "$STATE/env"; }
chmod +x "$HEARTBEAT"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>com.betpro.macnode</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>$HEARTBEAT</string></array>
<key>RunAtLoad</key><true/>
<key>StartInterval</key><integer>900</integer>
<key>ProcessType</key><string>Background</string>
<key>StandardOutPath</key><string>$STATE/launchd.out.log</string>
<key>StandardErrorPath</key><string>$STATE/launchd.err.log</string>
</dict></plist>
EOF

launchctl unload "$PLIST" >/dev/null 2>&1 || true
launchctl load "$PLIST"
/bin/bash "$HEARTBEAT"

echo 'BETPRO_MAC_NODE_INSTALLED'
echo "repo=$REPO"
echo 'cadence_seconds=900'
cat "$STATE/heartbeat.txt"
