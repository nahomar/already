# ALREADY — Deployment Guide

## TL;DR — one-command deploy

```bash
./scripts/deploy.sh railway     # or: fly, render
```

The script runs type-check → integration tests → builds the image →
deploys → waits for health check → runs read-only smoke tests against
the live URL. Total time: ~3 minutes for Railway/Fly, ~5 for Render.

First-time setup per platform is below.

---

Three deployment paths, from simplest to most scalable:

| Tier | Setup time | Monthly cost* | Good for |
|---|---|---|---|
| **Local Docker** | 5 min | $0 | Dev, demos, self-host hobby |
| **Railway / Fly / Render + Supabase** | 30 min | $5–50 | Early users, beta launches |
| **AWS / GCP + managed Postgres** | Half day | $200+ | Production scale |

*Costs exclude Claude API usage, which scales with traffic.

---

## Path 1 — Local Docker (simplest)

Everything runs on one machine. Bundled Postgres, optional MQTT for Zigbee.

```bash
# 1. Copy env template and fill in at least ANTHROPIC_API_KEY
cp server/.env.docker.example server/.env
$EDITOR server/.env

# 2. Start everything
docker compose up --build

# 3. With Zigbee IoT support
docker compose --profile iot up --build

# Server is now on http://localhost:3001
curl http://localhost:3001/api/health
```

Data persists in named volumes (`postgres-data`, `mqtt-data`, `audit-data`).
To wipe and start fresh:

```bash
docker compose down -v
```

---

## Path 2 — Hosted deployment (Railway + Supabase)

The recommended path for 0 → 10k users. Total cost ~$5–30/month.

### Step 1: Provision Postgres (pick one)

**Supabase** (free tier: 500 MB, 2 projects):
1. https://supabase.com/dashboard → New Project
2. Copy the Connection String from Project Settings → Database
3. Append `?sslmode=require`

**Neon** (free tier: 0.5 GB, autosuspends, great for low traffic):
1. https://console.neon.tech → Create project
2. Copy the pooled connection string (`-pooler`)

**Railway Postgres** (simplest if hosting on Railway, $5/month minimum):
1. https://railway.app → New Project → Postgres
2. Link to the server service and it auto-injects `DATABASE_URL`

### Step 2: Run migrations against hosted Postgres

```bash
cd server
DATABASE_URL="postgresql://user:pass@db.host.com:5432/already?sslmode=require" \
  npm run migrate
```

### Step 3: Deploy the server

**Railway** (recommended — native Docker, $5/month hobby plan):

```bash
# Install Railway CLI
npm i -g @railway/cli
railway login

# Link to a new project, point at server/ directory
cd server
railway init
railway up

# Set env vars
railway variables set ANTHROPIC_API_KEY=sk-ant-xxx
railway variables set JWT_SECRET="$(openssl rand -hex 32)"
railway variables set ALREADY_AUDIT_SECRET="$(openssl rand -hex 32)"
# Database URL is auto-injected if you added Postgres in Railway

# Open the deployed URL
railway open
```

**Fly.io** (generous free tier, global edge):

```bash
brew install flyctl
fly auth login
cd server
fly launch  # answers: Node app, yes Dockerfile, yes postgres (Fly Postgres) or supabase
fly secrets set ANTHROPIC_API_KEY=sk-ant-xxx
fly deploy
```

**Render** (straightforward, auto-deploy from GitHub):

1. Connect repo at https://dashboard.render.com
2. New → Web Service → Docker
3. Root directory: `server`
4. Add env vars in the UI
5. Point at Supabase/Neon for `DATABASE_URL`

### Step 4: Configure DNS + HTTPS

All three platforms (Railway, Fly, Render) give you:
- Free auto-renewing HTTPS
- A default subdomain (`*.up.railway.app` etc.)
- Custom domain: add your DNS record, they handle the cert

For custom domain `api.already.ai`:
1. Add a `CNAME` record pointing to the platform's domain
2. Add the custom domain in the platform's dashboard
3. Wait for HTTPS cert issue (<1 min)

### Step 5: Point the app at production

In `app/.env`:
```
EXPO_PUBLIC_API_BASE=https://api.already.ai
```

Rebuild the Expo app:
```bash
npx expo prebuild --clean
# Then: eas build or eas update for OTA
```

---

## Path 3 — AWS/GCP (production scale)

When you outgrow hobby hosting (>10k DAU, enterprise customers, custom VPC).

### AWS stack suggestion

```
┌──────────────────────────────────────────────────────┐
│  Route 53 → CloudFront (TLS termination, WAF)        │
│       │                                               │
│       ▼                                               │
│  ALB ──▶ ECS Fargate (2–10 tasks, Dockerfile)        │
│       ▼                                               │
│  RDS Postgres (db.t4g.medium, multi-AZ)              │
│                                                       │
│  Auxiliary:                                           │
│    ElastiCache Redis   — future BullMQ for workers   │
│    S3                  — audit log archival          │
│    Secrets Manager     — env vars                    │
│    CloudWatch          — logs + metrics              │
└──────────────────────────────────────────────────────┘
```

Rough monthly cost: ~$200–500 at low traffic.

### Infrastructure-as-code

Use Pulumi or Terraform. Key config:

- ECS task def: pin CPU=1024, memory=2048, use `awslogs` driver
- RDS: enable `rds.force_ssl=1`, automated backups 7 days
- ALB health check: `/api/health` every 15s, 200 expected
- Fargate Spot for non-prod to cut costs 70%

### Migrations in CI/CD

```yaml
# .github/workflows/deploy.yml snippet
- name: Run migrations
  run: |
    DATABASE_URL="${{ secrets.DATABASE_URL }}" \
      docker run --rm -e DATABASE_URL already-server \
      node dist/scripts/migrate.js
- name: Deploy server
  run: aws ecs update-service --force-new-deployment
```

---

## Required environment variables

### Minimum to boot

| Var | Why |
|---|---|
| `ANTHROPIC_API_KEY` | The AI brain |
| `DATABASE_URL` | Postgres (with `?sslmode=require` for hosted) |
| `JWT_SECRET` | Session signing |
| `ALREADY_AUDIT_SECRET` | Finance audit log HMAC |

### Enables feature sets

| Var | Unlocks |
|---|---|
| `TAVILY_API_KEY` | Real web search in research + missions |
| `BRAVE_API_KEY` | Fallback web search |
| `GOOGLE_CLIENT_ID`/`SECRET` | Gmail + Calendar signals |
| `GMAIL_PUBSUB_TOPIC` | Real-time Gmail push |
| `OPENWEATHER_API_KEY` | Real weather enrichment |
| `GOOGLE_MAPS_API_KEY` | Real traffic-aware routes |
| `ELEVENLABS_API_KEY` | Streaming Jarvis voice |
| `VAPI_API_KEY`+`VAPI_ASSISTANT_ID` | Autonomous phone calls |
| `PLAID_CLIENT_ID`+`SECRET` | Financial actuation |
| `ZIGBEE2MQTT_MQTT_URL` | Zigbee IoT |

Without optional keys, the corresponding features gracefully degrade:
tests skip, features return mock data or 503s.

---

## Secrets management

**Never commit `.env` to git.** `.gitignore` already covers this.

In production:
- **Railway / Fly / Render**: platform-native env var UI
- **AWS**: Secrets Manager + IAM task role
- **Docker Swarm / Kubernetes**: Swarm secrets / K8s Secrets

Rotate `ALREADY_AUDIT_SECRET` only through a planned migration — changing
it invalidates existing signatures in the audit log.

---

## Healthchecks + monitoring

- `GET /api/health` returns 200 when the server is up
- `GET /api/health/features` reports which integrations are live
- `GET /api/workers` shows cron job status
- `GET /api/finance/audit/verify` confirms the audit chain is intact

Point an uptime service (UptimeRobot, BetterStack) at `/api/health`
with a 30s interval. Alert on >2 consecutive failures.

For deeper observability:
- Pipe stdout to Datadog / Honeycomb / Better Stack Logs
- Add OpenTelemetry SDK (future work; trace Claude calls, Plaid calls)

---

## Backup strategy

| Data | Where | Backup |
|---|---|---|
| Postgres (memory, persons, signals, actions) | managed DB | Automated daily by provider |
| Audit log | Docker volume → S3/GCS sync nightly | Critical — never lose |
| User workspaces (extended tools) | Docker volume | Low priority |

For Supabase: Point-in-Time Recovery on paid plans.
For Neon: Built-in branching + PITR on paid.
For RDS: Automated backups + optional snapshots to S3.

For audit log specifically (hash-chained, so any loss is detectable):
```bash
# Nightly S3 sync
aws s3 cp /var/log/already/audit.log s3://already-audit-backup/$(date +%Y-%m-%d).log
```

---

## Running integration tests against a deployment

```bash
# Against production
TEST_BASE_URL=https://api.already.ai ./server/tests/e2e.sh --skip=finance,calls

# Against a Railway preview URL
TEST_BASE_URL=https://already-pr-42.up.railway.app ./server/tests/e2e.sh
```

Sections that skip automatically when keys aren't configured (so the
test suite remains green even with partial env):

- `voice`, `research`, `missions`, `vision` — skip without `ANTHROPIC_API_KEY`
- finance Plaid steps — skip without `PLAID_CLIENT_ID`
- calls — runs mission creation but won't actually dial without `VAPI_API_KEY`

---

## Zero-downtime deploys

ECS / Fargate / Railway all do rolling deploys by default. The server is
stateless except for:

- **In-memory stores** (person graph, sessions, mission state) — gone on
  restart unless you've migrated to Postgres. For true statelessness,
  wire the `StorageBackend` interface in `memory.ts` to a Postgres
  implementation (`CREATE TABLE memories ...`).
- **Audit log** — if on a Docker volume, survives restart within the same
  host. For multi-host deploys, write directly to S3 with strong consistency.

A full zero-downtime production setup requires moving all state into Postgres.
That's a separate migration PR — for now, a single-instance deploy with
local volumes is sufficient.

---

## CI/CD — GitHub Actions

Two workflows live in `.github/workflows/`:

### `test.yml` — on every PR and push to main

Runs four jobs in parallel:

| Job | What |
|---|---|
| `server-typecheck` | `tsc --noEmit` on the server |
| `server-integration` | Boots the server + runs the full e2e suite against it |
| `app-typecheck` | `tsc --noEmit` on the Expo app (known `useWebSocket.ts` error excluded) |
| `docker-build` | Builds the server Docker image with BuildKit cache |

Integration tests need two GitHub secrets:
- `ANTHROPIC_API_KEY` — required; most sections skip without it
- `TAVILY_API_KEY` — optional; research section falls back to mock if absent

Add them at: **Settings → Secrets and variables → Actions → New repository secret**.

### `deploy.yml` — on push to main

Auto-deploys to exactly one target based on the `DEPLOY_TARGET` repository variable:

```
Settings → Secrets and variables → Actions → Variables → New repository variable:
  DEPLOY_TARGET = railway   (or: fly, render)
  PRODUCTION_URL = https://api.already.ai   (optional, enables smoke tests)
```

Then add the platform-specific secret:

| `DEPLOY_TARGET` | Required secret | How to get it |
|---|---|---|
| `railway` | `RAILWAY_TOKEN` | `railway login` → `railway whoami --token` (or dashboard → Account → Tokens) |
| `fly` | `FLY_API_TOKEN` | `fly auth token` or dashboard → Personal Access Tokens |
| `render` | `RENDER_DEPLOY_HOOK` | Service dashboard → Settings → Deploy Hook URL |

After a deploy succeeds, a `smoke-test` job polls `PRODUCTION_URL/api/health`
for up to 5 minutes, then runs the read-only `health` section of the
integration suite against production.

### Dependabot

`.github/dependabot.yml` auto-opens weekly PRs for:
- npm deps in `/server` (grouped: typescript/types, anthropic)
- npm deps in `/app` (grouped: expo, react)
- GitHub Actions themselves (monthly)

### Deploying manually without CI

```bash
./scripts/deploy.sh railway   # or: fly, render
```

This script is equivalent to what the CI workflow does but runs locally.
Useful for the first deploy, hotfixes, or when you want to watch it happen.

---

## First-time platform setup

### Railway (recommended for 0 → 10k users)

```bash
npm i -g @railway/cli
railway login

cd server
railway init                    # creates a project + links this directory
railway add --plugin postgres   # adds Postgres, auto-injects DATABASE_URL

# Set secrets (or use the dashboard)
railway variables set ANTHROPIC_API_KEY=sk-ant-xxx
railway variables set JWT_SECRET="$(openssl rand -hex 32)"
railway variables set ALREADY_AUDIT_SECRET="$(openssl rand -hex 32)"

railway up                      # deploy
railway domain                  # assign a *.up.railway.app URL
```

Then, in the GitHub repo: **Settings → Secrets → new `RAILWAY_TOKEN`**,
**Settings → Variables → `DEPLOY_TARGET=railway`**.

### Fly.io

```bash
brew install flyctl
fly auth login

cd server
fly launch --copy-config         # uses the committed fly.toml
fly volumes create already_audit --size 1 --region ord   # for audit log persistence

# Set secrets
fly secrets set ANTHROPIC_API_KEY=sk-ant-xxx
fly secrets set JWT_SECRET="$(openssl rand -hex 32)"
fly secrets set ALREADY_AUDIT_SECRET="$(openssl rand -hex 32)"
fly secrets set DATABASE_URL="postgresql://...?sslmode=require"  # Neon/Supabase

fly deploy
fly status
```

For GitHub auto-deploy: **`fly auth token`** → add as `FLY_API_TOKEN` secret.

### Render (GitHub-native, zero CLI)

1. Push this repo to GitHub
2. Render dashboard → **New → Blueprint**
3. Point at the repo — it reads `render.yaml` and creates both the server
   and the Postgres database in one click
4. In the service settings, paste `ANTHROPIC_API_KEY` (marked `sync: false`
   in the blueprint so it stays out of git)
5. Render auto-deploys on every push to main — no extra secrets needed

For the deploy workflow to coordinate: **Settings → new `RENDER_DEPLOY_HOOK`** secret.

