# ALREADY — Integration Tests

End-to-end test runner that exercises every endpoint built so far.

## Running

```bash
# Full run (boots server, runs tests, tears down)
npm run test:e2e

# Against an already-running server
TEST_BASE_URL=http://localhost:3001 ./node_modules/.bin/tsx tests/integration.ts

# Limit to one section
./tests/e2e.sh -- --section=finance

# Skip sections
./tests/e2e.sh -- --skip=calls,vision
```

## Sections

| Section | Endpoints tested |
|---|---|
| `health` | `/api/health`, `/api/health/features`, `/api/health/fastpath`, `/api/health/memory/:userId` |
| `signals` | `/api/signals` ingestion → `/api/actions` generation |
| `fastpath` | Regex intent shortcut path |
| `voice` | `/api/voice` conversational Claude |
| `research` | `/api/research` multi-step reasoning |
| `missions` | `/api/missions` long-running agent lifecycle |
| `persons` | `/api/persons` upsert, merge, upcoming dates |
| `safety` | `/api/safety/deadman/*` enroll, touch, status |
| `workers` | `/api/workers` registered jobs + manual run |
| `devices` | `/api/devices/register`, heartbeat, handoff |
| `iot` | `/api/iot` mesh devices, HomeKit sync, command drain |
| `finance` | `/api/finance` propose, compliance, audit chain verify |
| `calls` | `/api/calls/negotiate` mission draft creation |
| `vision` | `/api/vision` input validation |

## Graceful skips

Tests automatically skip when optional integrations aren't configured:

- No `ANTHROPIC_API_KEY` → skips Claude-dependent sections
- No `TAVILY_API_KEY` / `BRAVE_API_KEY` → research runs with mock search
- No `PLAID_CLIENT_ID` → skips Plaid link-token test (but still runs compliance/audit tests)
- No `VAPI_API_KEY` → calls mission stays in draft (doesn't actually place)
- No `ZIGBEE2MQTT_MQTT_URL` → zigbee adapter reports unavailable

## Exit codes

- `0` — all tests passed (or skipped for legitimate reasons)
- `1` — at least one test failed
- `2` — test runner crash (server failed to boot, etc.)

## Adding new tests

1. Pick or create a section in `integration.ts`
2. Wrap behavior in `reporter.test('name', async () => { ... })`
3. Use `request()`, `assert()`, `assertEqual()`, `assertShape()`, `waitFor()` from `lib/client.ts`
4. Update this README's table

## What the tests do NOT cover yet

- WebSocket streaming (`/ws`) — would need a WS client harness
- Streaming voice SSE (`/api/voice/stream`) — same
- Google OAuth roundtrip (requires browser)
- Real Gmail push — requires live Pub/Sub + tunneled webhook
- Real Plaid transfer execution — requires sandbox accounts + webhooks
- Real VAPI calls — would actually dial a number (cost $ per minute)
- iOS/Android native modules (wake word, Porcupine, AirPods, etc.)

For those, use manual QA against a staging environment.
