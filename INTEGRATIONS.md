# ALREADY — Integrations Setup Guide

Each integration unlocks a category of features. All are optional — the app runs with just `ANTHROPIC_API_KEY`. Add the ones you want in the order listed below (easiest → hardest).

For each, the pattern is:
1. Sign up on the vendor's site
2. Copy the key
3. Set it as a Railway variable: `railway variable set KEY=value --service already-server`
4. (Or for GitHub Actions CI: `gh secret set KEY --repo nahomar/already`)

The server picks up new vars on next deploy (~30s via `railway up --detach` or by pushing to main).

---

## 1. Tavily — web search for research mode (5 minutes)

**Why:** Powers `/api/research` multi-step reasoning with real web results. Without it, research falls back to mock data.

**Free tier:** 1,000 requests/month. More than enough for personal use and pre-launch.

### Steps

1. Go to **https://app.tavily.com/sign-in**
2. Sign up with Google or email
3. **API Keys → Create key** → copy `tvly-xxx`
4. Set on Railway:
   ```bash
   cd /Users/nahom/already/server
   railway variable set TAVILY_API_KEY=tvly-xxx --service already-server
   ```
5. Also set the GitHub secret so CI tests hit real search:
   ```bash
   gh secret set TAVILY_API_KEY --body "tvly-xxx" --repo nahomar/already
   ```

### Verify

```bash
curl -X POST https://already-server-production.up.railway.app/api/research \
  -H "Content-Type: application/json" \
  -d '{"question": "latest SEC crypto regulations", "maxTurns": 2}'
# Response should include sources[] with real URLs
```

---

## 2. Brave Search — research fallback (5 minutes)

**Why:** Fallback if Tavily hits its rate limit or returns nothing. Also broader coverage.

**Free tier:** 2,000 requests/month.

1. https://api-dashboard.search.brave.com/register
2. Create a subscription → **Free plan**
3. Copy the subscription token
4. `railway variable set BRAVE_API_KEY=BSA-xxx --service already-server`

---

## 3. Google Cloud (Gmail + Calendar + Maps) — 15 minutes

**Why:** Three integrations in one project — reading emails, calendar context, traffic-aware routing.

### Step 1: Create project

1. https://console.cloud.google.com/projectcreate
2. Name: `ALREADY`
3. Create

### Step 2: Enable APIs

https://console.cloud.google.com/apis/library — enable all three:
- Gmail API
- Google Calendar API
- Directions API (for Maps)

### Step 3: OAuth credentials (for Gmail/Calendar)

1. **APIs & Services → Credentials → Create Credentials → OAuth client ID**
2. If asked, configure OAuth consent screen first:
   - User type: External
   - App name: `ALREADY`
   - Scopes: `gmail.readonly`, `calendar.readonly`, `userinfo.email`
3. Application type: **Web application**
4. Authorized redirect URIs:
   ```
   https://already-server-production.up.railway.app/api/auth/google/callback
   http://localhost:3001/api/auth/google/callback
   ```
5. Copy **Client ID** + **Client secret**

```bash
railway variable set GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com --service already-server
railway variable set GOOGLE_CLIENT_SECRET=GOCSPX-xxx --service already-server
railway variable set GOOGLE_REDIRECT_URI=https://already-server-production.up.railway.app/api/auth/google/callback --service already-server
```

### Step 4: Maps API key (separate from OAuth)

1. **APIs & Services → Credentials → Create Credentials → API key**
2. Restrict to Directions API only (safety)

```bash
railway variable set GOOGLE_MAPS_API_KEY=AIzaSy... --service already-server
```

### Step 5 (optional — real-time Gmail push)

For instant email ingestion instead of 60s polling:
1. Create Pub/Sub topic: `projects/YOUR-PROJECT/topics/already-gmail`
2. Grant `gmail-api-push@system.gserviceaccount.com` Pub/Sub Publisher
3. Create push subscription → `https://already-server-production.up.railway.app/api/webhooks/gmail`

```bash
railway variable set GMAIL_PUBSUB_TOPIC=projects/your-project/topics/already-gmail --service already-server
```

---

## 4. OpenWeatherMap — weather enrichment (5 minutes)

**Why:** Real weather + hourly forecast for commute/umbrella decisions. Falls back to mock without it.

**Free tier:** 1,000 calls/day.

1. https://openweathermap.org/api → sign up
2. API keys → default key (activates in ~1 hour)
3. `railway variable set OPENWEATHER_API_KEY=xxx --service already-server`

---

## 5. ElevenLabs — streaming Jarvis voice (10 minutes)

**Why:** Replaces `expo-speech` (robotic) with a warm, calm Jarvis voice that streams as Claude generates. Enables the "interrupt mid-sentence" feature.

**Free tier:** 10k characters/month (~15 minutes of speech).

1. https://elevenlabs.io/sign-up
2. **Voice Library** → find "Adam" or clone your own voice
3. Copy voice ID from the URL
4. **Profile → API Keys → Create**

```bash
railway variable set ELEVENLABS_API_KEY=xi-xxx --service already-server
railway variable set ELEVENLABS_VOICE_ID=pNInz6obpgDQGcFmaJgB --service already-server
```

---

## 6. VAPI — autonomous phone calls (15 minutes)

**Why:** The "ALREADY saved me $300 on Comcast" feature. Actually places outbound calls, navigates IVRs, negotiates with humans.

**Pricing:** ~$0.10/minute of call time. No free tier for production calls.

### Steps

1. https://dashboard.vapi.ai/register
2. Create an Assistant:
   - Provider: **Anthropic**
   - Model: `claude-sonnet-4-5`
   - System prompt: *(we set this per-call at runtime — leave blank)*
   - First message: `"Hi, I'm calling on behalf of my client."`
3. Copy **Assistant ID**
4. **Settings → API Keys → Create**

```bash
railway variable set VAPI_API_KEY=xxx --service already-server
railway variable set VAPI_ASSISTANT_ID=xxx --service already-server
```

### Verify

```bash
# Dry run — creates a draft mission but doesn't dial
curl -X POST https://already-server-production.up.railway.app/api/calls/negotiate \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "demo-user",
    "targetNumber": "+18005551234",
    "provider": "Comcast",
    "currentRate": 107,
    "previousRate": 89
  }'
```

The mission stays in `draft` status. Approve it to dial for real.

---

## 7. Plaid — financial actuation (30 minutes + KYC)

**Why:** Read bank transactions (auto-detect subscription price hikes), move money between user's own accounts with 2FA approval.

**Pricing:** $0 for Auth/Transactions in sandbox, real fees start at ~$0.60/user/month in production.

### Steps

1. https://dashboard.plaid.com/signup
2. Complete company verification (required even for sandbox)
3. **Team Settings → API → Keys** → copy:
   - `client_id`
   - `sandbox` secret (for dev) or `development`/`production` secret (for real)

```bash
railway variable set PLAID_CLIENT_ID=xxx --service already-server
railway variable set PLAID_SECRET=xxx --service already-server
railway variable set PLAID_ENV=sandbox --service already-server
railway variable set PLAID_WEBHOOK_URL=https://already-server-production.up.railway.app/api/finance/webhooks/plaid --service already-server
```

### Moving to production

Production access requires:
- SOC 2 Type II (cost: ~$10-30k if you don't have it)
- Signed Plaid MSA
- Verified company (EIN, incorporation docs)
- Compliance with state money-transmitter laws if moving money

For MVP, **stay in sandbox**. The `compliance.ts` and audit log work identically — you're just not actually moving real money.

---

## 8. Picovoice — "Already" wake word (15 minutes)

**Why:** On-device wake word detection so the app listens for "Already" without sending audio anywhere.

**Free tier:** 3 users for personal/hobby projects.

### Steps

1. https://console.picovoice.ai → sign up
2. **Access Keys → Copy Access Key**
3. **Porcupine → Train Keyword Model**:
   - Keyword: `Already`
   - Platforms: iOS + Android
   - Language: English
4. Download the `.ppn` files → drop in `app/assets/wake-words/`

```bash
# app/.env (not Railway — this is client-side)
EXPO_PUBLIC_PICOVOICE_KEY=xxx
EXPO_PUBLIC_ALREADY_KEYWORD_PATH=assets/wake-words/already_ios.ppn
```

---

## Batch-set everything at once

Once you have all the keys, here's a one-liner that sets them all:

```bash
cd /Users/nahom/already/server
railway variable set \
  TAVILY_API_KEY=tvly-xxx \
  BRAVE_API_KEY=BSA-xxx \
  GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com \
  GOOGLE_CLIENT_SECRET=GOCSPX-xxx \
  GOOGLE_REDIRECT_URI=https://already-server-production.up.railway.app/api/auth/google/callback \
  GOOGLE_MAPS_API_KEY=AIzaSy-xxx \
  OPENWEATHER_API_KEY=xxx \
  ELEVENLABS_API_KEY=xi-xxx \
  ELEVENLABS_VOICE_ID=pNInz6obpgDQGcFmaJgB \
  VAPI_API_KEY=xxx \
  VAPI_ASSISTANT_ID=xxx \
  PLAID_CLIENT_ID=xxx \
  PLAID_SECRET=xxx \
  PLAID_ENV=sandbox
```

Then verify all feature flags flip to `true`:

```bash
curl https://already-server-production.up.railway.app/api/health/features | jq
```

---

## Rough cost at scale

| Service | 100 users | 1k users | 10k users |
|---|---|---|---|
| Claude API | ~$50/mo | ~$500/mo | ~$5k/mo |
| Tavily | Free | $50/mo | $500/mo |
| ElevenLabs | $5/mo | $99/mo | $330/mo |
| VAPI | $5-50/mo (use-dependent) | $500-5k/mo | $10k+/mo |
| Plaid (sandbox) | Free | Free | Free |
| Plaid (production) | ~$60/mo | ~$600/mo | ~$6k/mo |
| Railway | $5/mo | $20/mo | $200/mo |

Biggest cost drivers: Claude (token usage) and VAPI (call minutes). Optimize with the on-device LLM router + fast path (already built) to keep Claude calls to 20-30% of requests.
