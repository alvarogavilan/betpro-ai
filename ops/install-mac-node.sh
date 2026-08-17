#!/bin/bash
set -u

REPO="/Users/alvaro/betpro-ai"
PLIST="$HOME/Library/LaunchAgents/com.betpro.macnode.plist"
SCRIPT="$REPO/ops/mac-node-heartbeat.sh"

mkdir -p "$HOME/Library/LaunchAgents"
chmod +x "$SCRIPT"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.betpro.macnode</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$SCRIPT</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>StartInterval</key>
  <integer>300</integer>
  <key>StandardOutPath</key>
  <string>$REPO/.betpro-mac-node/launchd.out.log</string>
  <key>StandardErrorPath</key>
  <string>$REPO/.betpro-mac-node/launchd.err.log</string>
</dict>
</plist>
EOF

mkdir -p "$REPO/.betpro-mac-node"
launchctl unload "$PLIST" >/dev/null 2>&1 || true
launchctl load "$PLIST"
/bin/bash "$SCRIPT"

echo "BETPRO_MAC_NODE_INSTALLED"
cat "$REPO/.betpro-mac-node/status.txt"
