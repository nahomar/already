#!/usr/bin/env bash
# End-to-end test wrapper: spin up the server, run tests, tear down.
#
# Usage:
#   ./tests/e2e.sh                           # full run against a fresh server
#   ./tests/e2e.sh --section=finance         # limit sections (passes through)
#   TEST_BASE_URL=http://host:port npm run test:e2e  # reuse a running server

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
LOG_FILE="$(mktemp -t already-e2e-server.XXXXXX)"

cleanup() {
  if [[ -n "${SERVER_PID:-}" ]]; then
    echo "[e2e] Stopping server PID=$SERVER_PID"
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  echo "[e2e] Server log: $LOG_FILE"
}
trap cleanup EXIT

# Skip boot if user points at an existing server
if [[ -n "${TEST_BASE_URL:-}" ]]; then
  echo "[e2e] Using existing server at $TEST_BASE_URL"
else
  export TEST_BASE_URL="http://localhost:3001"

  echo "[e2e] Starting server (log: $LOG_FILE)..."
  cd "$SERVER_DIR"
  ./node_modules/.bin/tsx src/index.ts >"$LOG_FILE" 2>&1 &
  SERVER_PID=$!

  # Wait up to 20s for /api/health
  for i in {1..40}; do
    if curl -sf "$TEST_BASE_URL/api/health" >/dev/null 2>&1; then
      echo "[e2e] Server ready after ${i}0.5s"
      break
    fi
    sleep 0.5
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
      echo "[e2e] Server died during boot. Last 30 lines of log:"
      tail -30 "$LOG_FILE"
      exit 2
    fi
  done

  if ! curl -sf "$TEST_BASE_URL/api/health" >/dev/null; then
    echo "[e2e] Server never became healthy. Log:"
    tail -50 "$LOG_FILE"
    exit 2
  fi
fi

cd "$SERVER_DIR"
./node_modules/.bin/tsx tests/integration.ts "$@"
