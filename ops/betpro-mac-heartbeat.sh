#!/bin/bash
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$SCRIPT_DIR/.." && pwd)"
STATE="$HOME/.betpro-ai-runtime"
ENV_FILE="$STATE/env"
mkdir -p "$STATE"

if [ -f "$ENV_FILE" ]; then
  chmod 600 "$ENV_FILE" >/dev/null 2>&1 || true
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
fi

find_node(){
  for candidate in "$(command -v node 2>/dev/null || true)" /usr/local/bin/node /opt/homebrew/bin/node; do
    [ -n "$candidate" ] && [ -x "$candidate" ] && { echo "$candidate"; return 0; }
  done
  return 1
}

mac_runner_eligibility(){
  MACOS_VERSION="unavailable"
  MACOS_ARCH="$(uname -m 2>/dev/null || echo unavailable)"
  SELF_HOSTED_ELIGIBLE="no"
  SELF_HOSTED_REASON="macos_version_unavailable"
  if command -v sw_vers >/dev/null 2>&1; then
    MACOS_VERSION="$(sw_vers -productVersion 2>/dev/null || echo unavailable)"
    MACOS_MAJOR="$(printf '%s' "$MACOS_VERSION" | awk -F. '{print $1}')"
    case "$MACOS_ARCH" in
      x86_64|arm64) ARCH_OK=1 ;;
      *) ARCH_OK=0 ;;
    esac
    if [ "$ARCH_OK" = "0" ]; then
      SELF_HOSTED_REASON="unsupported_architecture"
    elif [ "$MACOS_MAJOR" -ge 11 ] 2>/dev/null; then
      SELF_HOSTED_ELIGIBLE="yes"
      SELF_HOSTED_REASON="github_runner_supported_macos"
    else
      SELF_HOSTED_REASON="requires_macos_11_or_later"
    fi
  fi
}

cd "$REPO" || exit 1
NODE_BIN="$(find_node || true)"
SYNC="none"
if command -v git >/dev/null 2>&1 && [ -d .git ]; then
  git fetch origin main >/dev/null 2>&1 || true
  DIRTY="$(git status --porcelain | wc -l | tr -d ' ')"
  HEAD="$(git rev-parse HEAD 2>/dev/null || echo unavailable)"
  ORIGIN="$(git rev-parse origin/main 2>/dev/null || echo unavailable)"
  if [ "$DIRTY" = "0" ] && [ "$HEAD" != "$ORIGIN" ] && [ "$ORIGIN" != "unavailable" ]; then
    git merge --ff-only origin/main >/dev/null 2>&1 && SYNC="fast-forward" || SYNC="blocked"
  fi
else
  DIRTY="unknown"; HEAD="unavailable"; ORIGIN="unavailable"; SYNC="git-unavailable"
fi

OBSERVER_EXIT=127
BUDGET_EXIT=127
if [ -n "$NODE_BIN" ]; then
  BETPRO_REPO="$REPO" BETPRO_LOCAL_STATE_DIR="$STATE" "$NODE_BIN" "$REPO/ops/betpro-local-observer.mjs" >> "$STATE/observer.log" 2>&1
  OBSERVER_EXIT=$?
  BETPRO_ACTIONS_BUDGET_ENFORCE=1 BETPRO_REPO="$REPO" BETPRO_LOCAL_STATE_DIR="$STATE" "$NODE_BIN" "$REPO/ops/actions-budget-audit.mjs" >> "$STATE/actions-budget.log" 2>&1
  BUDGET_EXIT=$?
fi

if [ "$BUDGET_EXIT" = "0" ]; then
  BUDGET_POLICY="pass"
elif [ "$BUDGET_EXIT" = "127" ]; then
  BUDGET_POLICY="unavailable"
else
  BUDGET_POLICY="fail"
fi

mac_runner_eligibility

{
  echo "BETPRO_MAC_NODE=1"
  echo "timestamp=$(date '+%Y-%m-%d %H:%M:%S %z')"
  echo "repo=$REPO"
  echo "node=$([ -n "$NODE_BIN" ] && "$NODE_BIN" --version 2>/dev/null || echo unavailable)"
  echo "head=$HEAD"
  echo "origin_main=$ORIGIN"
  echo "dirty_files=$DIRTY"
  echo "sync_action=$SYNC"
  echo "observer_exit=$OBSERVER_EXIT"
  echo "actions_budget_exit=$BUDGET_EXIT"
  echo "actions_budget_policy=$BUDGET_POLICY"
  echo "macos_version=$MACOS_VERSION"
  echo "macos_arch=$MACOS_ARCH"
  echo "github_self_hosted_runner_eligible=$SELF_HOSTED_ELIGIBLE"
  echo "github_self_hosted_runner_reason=$SELF_HOSTED_REASON"
  echo "env_file_present=$([ -f "$ENV_FILE" ] && echo yes || echo no)"
} > "$STATE/heartbeat.txt"
