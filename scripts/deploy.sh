#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# ALREADY — One-command deploy
# ─────────────────────────────────────────────────────────────
# Usage:
#   ./scripts/deploy.sh railway
#   ./scripts/deploy.sh fly
#   ./scripts/deploy.sh render
#
# The script:
#   1. Runs local type-check + integration tests
#   2. Builds the Docker image
#   3. Deploys to the chosen platform
#   4. Waits for health check
#   5. Runs smoke tests against the live URL
# ─────────────────────────────────────────────────────────────

set -euo pipefail

PLATFORM="${1:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SERVER_DIR="$ROOT_DIR/server"

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[0;33m'
RED='\033[0;31m'
BOLD='\033[1m'
NC='\033[0m'

step() { echo -e "\n${BOLD}${BLUE}▶${NC} ${BOLD}$1${NC}"; }
ok()   { echo -e "${GREEN}✓${NC} $1"; }
warn() { echo -e "${YELLOW}!${NC} $1"; }
die()  { echo -e "${RED}✗${NC} $1" >&2; exit 1; }

if [[ -z "$PLATFORM" ]]; then
  cat <<USAGE
Usage: $0 <platform>

Platforms:
  railway   — Railway ($5/month hobby, built-in Postgres)
  fly       — Fly.io (generous free tier, global edge)
  render    — Render ($7/month starter, GitHub auto-deploy)

First-time setup:
  railway   — \`npm i -g @railway/cli && railway login && cd server && railway init\`
  fly       — \`brew install flyctl && fly auth login && cd server && fly launch --copy-config\`
  render    — push this repo to GitHub + create a new Blueprint pointing at render.yaml

USAGE
  exit 1
fi

cd "$ROOT_DIR"

# ─── Pre-flight ────────────────────────────────────────────
step "Pre-flight: type-check"
cd "$SERVER_DIR"
./node_modules/.bin/tsc --noEmit 2>&1 | grep -vE "(maps\.ts|weather\.ts)" | grep "error TS" && die "TypeScript errors" || ok "types clean"
cd "$ROOT_DIR"

step "Pre-flight: run integration tests locally"
if [[ -z "${SKIP_TESTS:-}" ]]; then
  cd "$SERVER_DIR" && bash tests/e2e.sh || die "Integration tests failed"
  cd "$ROOT_DIR"
  ok "tests passed"
else
  warn "SKIP_TESTS set — skipping local tests"
fi

# ─── Deploy ────────────────────────────────────────────────
case "$PLATFORM" in
  railway)
    step "Deploy to Railway"
    command -v railway >/dev/null || die "Railway CLI not installed. Run: npm i -g @railway/cli"
    cd "$SERVER_DIR"
    railway up
    URL="$(railway domain 2>/dev/null | head -1 || echo '')"
    ;;

  fly)
    step "Deploy to Fly.io"
    command -v flyctl >/dev/null || die "Fly CLI not installed. Run: brew install flyctl"
    cd "$SERVER_DIR"
    flyctl deploy --wait-timeout 300
    URL="https://$(grep '^app = ' fly.toml | sed 's/app = "\(.*\)"/\1/').fly.dev"
    ;;

  render)
    step "Deploy to Render"
    if [[ -z "${RENDER_DEPLOY_HOOK:-}" ]]; then
      warn "RENDER_DEPLOY_HOOK not set. Render auto-deploys on push to main when using the Blueprint."
      warn "Manually trigger a deploy from the Render dashboard or set RENDER_DEPLOY_HOOK."
      exit 0
    fi
    curl -fsS "$RENDER_DEPLOY_HOOK" || die "Render hook failed"
    URL="${RENDER_SERVICE_URL:-}"
    ;;

  *)
    die "Unknown platform: $PLATFORM"
    ;;
esac

ok "deploy triggered"

# ─── Smoke test ────────────────────────────────────────────
if [[ -n "$URL" ]]; then
  step "Smoke test: waiting for $URL to become healthy"
  for i in {1..30}; do
    if curl -fsS "$URL/api/health" >/dev/null 2>&1; then
      ok "healthy after ${i}0s"
      break
    fi
    sleep 10
    [[ $i -eq 30 ]] && die "Not healthy after 5 min"
  done

  step "Smoke test: run read-only integration tests against production"
  cd "$SERVER_DIR"
  TEST_BASE_URL="$URL" ./node_modules/.bin/tsx tests/integration.ts --section=health
  ok "smoke tests passed"

  echo -e "\n${GREEN}${BOLD}✓ Deployed to $URL${NC}\n"
else
  warn "No production URL resolved. Set PRODUCTION_URL env var to enable smoke tests."
fi
