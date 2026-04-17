# ALREADY — Custom Domain Setup

Replacing `https://already-server-production.up.railway.app` with something like `api.already.ai`.

**Setup time:** 5 minutes of your time + 10 min to 48h of DNS propagation (usually <1h).

---

## Step 0 — Buy the domain (if you haven't)

Three reasonable registrars:

| Registrar | Pros | Pros |
|---|---|---|
| **Cloudflare Registrar** | At-cost pricing, built-in DNS | Requires moving DNS to Cloudflare |
| **Porkbun** | Cheap, decent UX | Smaller brand |
| **Namecheap** | Well-known, solid | Has upsells you'll ignore |

`.ai` domain is ~$70/year (via Cloudflare at-cost) or $80-110 elsewhere.
`.com` domain is ~$10-15/year everywhere.

Recommended: `already.ai` if available, otherwise `alreadyapp.com` or `getalready.com`.

---

## Step 1 — Add the domain to Railway

1. Go to https://railway.com/project/3097a79a-f3da-4a96-9418-8c3bd3b77fa8
2. Select the **already-server** service
3. **Settings → Networking → Custom Domain**
4. Enter `api.already.ai` (or your chosen subdomain)
5. Railway shows you the **CNAME target** — copy it

It looks like: `iq3rc2cg.up.railway.app` (your specific one will differ).

---

## Step 2 — Add the DNS record at your registrar

### If your domain is at Cloudflare (recommended)

1. https://dash.cloudflare.com → select the domain
2. **DNS → Records → Add record**
3. Settings:
   - Type: `CNAME`
   - Name: `api` (this becomes `api.already.ai`)
   - Target: the Railway target from step 1
   - Proxy status: **DNS only** (the gray cloud — NOT orange)
     - Why gray: Cloudflare's orange proxy strips Railway's TLS handshake
4. Save

### If your domain is at Namecheap / Porkbun / GoDaddy

1. Log in to the registrar
2. Find **DNS management** for your domain
3. Add a new record:
   - Type: `CNAME`
   - Host: `api`
   - Value: the Railway target
   - TTL: 300 (or automatic)
4. Save

---

## Step 3 — Wait for propagation

Railway will verify the DNS record and automatically issue a TLS cert from Let's Encrypt.

Check progress:
```bash
# Resolves the CNAME
dig api.already.ai CNAME +short

# Checks if the cert is issued
curl -I https://api.already.ai
```

Typical timing:
- DNS: 5-15 minutes
- Cert issue: 1-3 minutes after DNS resolves
- Total: usually under 20 minutes

If it's still failing after 1 hour:
- Confirm the CNAME target matches exactly (case-sensitive)
- If using Cloudflare, confirm proxy is **off** (gray cloud)
- Check for conflicting records (existing A or AAAA at the same name)

---

## Step 4 — Update app + CI to use the new URL

Once `https://api.already.ai/api/health` returns 200:

### App
```bash
# app/.env
EXPO_PUBLIC_API_BASE=https://api.already.ai
```

Rebuild/redeploy the app:
```bash
cd /Users/nahom/already/app
npx expo export:web        # for web demo
eas update                  # for OTA mobile update
```

### CI
```bash
gh variable set PRODUCTION_URL --body "https://api.already.ai" --repo nahomar/already
```

### Google OAuth redirect URI

If you'd set up Google OAuth earlier, update the authorized redirect in Google Cloud Console:
```
https://api.already.ai/api/auth/google/callback
```

(Keep the Railway URL as a backup redirect during cutover.)

### Railway service variable

```bash
cd /Users/nahom/already/server
railway variable set GOOGLE_REDIRECT_URI=https://api.already.ai/api/auth/google/callback --service already-server
```

---

## Step 5 — Keep the Railway URL working (as backup)

Don't delete the `*.up.railway.app` URL. Both will serve the same service.
Useful for debugging if DNS breaks.

---

## Subdomain plan (for later)

Once you have the root domain, set up these subdomains:

| Subdomain | Points to | Purpose |
|---|---|---|
| `api.already.ai` | Railway server | The API + landing |
| `app.already.ai` | Expo web / Vercel | The actual app UI |
| `www.already.ai` | Marketing landing (Vercel/Cloudflare Pages) | The pitch page |
| `docs.already.ai` | Your docs (Mintlify or self-hosted) | API reference + guides |
| `status.already.ai` | BetterStack or Instatus | Uptime status page |

For each: same CNAME flow as above.

---

## Apex domain (no subdomain) — tricky

If you want to point `already.ai` (not `app.already.ai`) at Railway:

1. Railway doesn't natively support apex CNAMEs (DNS spec limitation)
2. Workaround: use Cloudflare's **CNAME flattening** — add the CNAME at apex, Cloudflare handles the DNS trickery
3. Or: put Cloudflare Pages or Vercel at apex (they support apex natively), configure it to proxy to Railway

For MVP: use `api.already.ai` for the API and `already.ai` either on Cloudflare Pages as a marketing landing or redirected to the app.

---

## Cost summary

| Thing | Cost |
|---|---|
| Domain (`.ai`, 1 year) | $60-110 |
| Cloudflare DNS | $0 |
| Railway custom domain | $0 (included in Hobby plan) |
| Let's Encrypt cert | $0 |
| **Total** | **$60-110/year** |

No ongoing fees beyond domain renewal.
