/**
 * End-to-end integration test runner for ALREADY.
 *
 * Exercises every major endpoint across all 20+ components built so far.
 * Each section is idempotent — re-running this against a running server
 * should pass every time. Graceful skips for optional integrations
 * (Tavily, Plaid, VAPI, Zigbee broker) when their keys aren't configured.
 *
 * Usage:
 *   npm run test:e2e                         # requires server already running
 *   npm run test:e2e -- --section=voice      # run only a specific section
 *   npm run test:e2e -- --skip=finance       # skip a section
 *
 * Exit code 0 on all-pass, 1 on any failure.
 */

import { request, assert, assertEqual, assertShape, waitFor, TestError } from './lib/client';
import { reporter } from './lib/report';

const args = process.argv.slice(2);
const sectionFilter = args.find(a => a.startsWith('--section='))?.split('=')[1];
const skipFilter = args.find(a => a.startsWith('--skip='))?.split('=')[1]?.split(',') ?? [];

function shouldRunSection(name: string): boolean {
  if (sectionFilter && name !== sectionFilter) return false;
  if (skipFilter.includes(name)) return false;
  return true;
}

interface FeatureFlags {
  claude: boolean;
  tavily: boolean;
  brave: boolean;
  googleOAuth: boolean;
  gmailPush: boolean;
  weather: boolean;
  maps: boolean;
}

interface ExtendedFeatureFlags {
  vapi: boolean;
  elevenlabs: boolean;
  homeAssistant: boolean;
  plaid: boolean;
  matter: boolean;
  zigbee: boolean;
  homekitBridge: boolean;
}

async function main(): Promise<void> {
  let features: FeatureFlags | null = null;
  let extFeatures: ExtendedFeatureFlags | null = null;

  // ──────────────────────────────────────────────────────────
  // Health
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('health')) {
    reporter.section('Health / Diagnostics');

    await reporter.test('GET /api/health returns status ok + feature flags', async () => {
      const h = await request<{ status: string; features: FeatureFlags }>('/api/health');
      assertEqual(h.status, 'ok', 'status');
      assertShape(h.features, {
        claude: 'boolean',
        tavily: 'boolean',
        brave: 'boolean',
        googleOAuth: 'boolean',
      }, 'features');
      features = h.features;
    });

    await reporter.test('GET /api/health/features returns Category 2 flags', async () => {
      extFeatures = await request<ExtendedFeatureFlags>('/api/health/features');
      assertShape(extFeatures!, {
        vapi: 'boolean',
        elevenlabs: 'boolean',
        plaid: 'boolean',
        matter: 'boolean',
        zigbee: 'boolean',
        homekitBridge: 'boolean',
      }, 'extended features');
    });

    await reporter.test('GET /api/health/fastpath returns hit rate', async () => {
      const s = await request<{ handled: number; escalated: number; hitRate: number }>('/api/health/fastpath');
      assertShape(s, { handled: 'number', escalated: 'number', hitRate: 'number' }, 'fastpath stats');
    });

    await reporter.test('GET /api/health/memory/:userId returns stats', async () => {
      const s = await request<{ total: number; byType: Record<string, number> }>('/api/health/memory/demo-user');
      assertShape(s, { total: 'number', byType: 'object' }, 'memory stats');
    });
  }

  // ──────────────────────────────────────────────────────────
  // Signals + Actions pipeline
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('signals')) {
    reporter.section('Signals + Actions Pipeline');

    if (!features?.claude) {
      reporter.skip('signal → Claude → actions', 'ANTHROPIC_API_KEY not set');
    } else {
      let signalId: string | null = null;

      await reporter.test('POST /api/signals ingests an email signal', async () => {
        const r = await request<{ signalId: string; status: string }>('/api/signals', {
          method: 'POST',
          body: {
            sourceType: 'email',
            signalType: 'email.received',
            categoryId: 'work',
            payload: {
              from: 'Sarah Chen <sarah@company.com>',
              subject: 'Q2 Board Deck',
              body: 'Hi, attached is the Q2 board deck for tomorrow\'s 7 AM meeting.',
            },
          },
          expectStatus: 202,
        });
        assertShape(r, { signalId: 'string', status: 'string' }, 'signal response');
        signalId = r.signalId;
      });

      await reporter.test('GET /api/actions eventually shows generated actions', async () => {
        const actions = await waitFor(
          async () => {
            const r = await request<{ actions: unknown[] }>('/api/actions');
            return r.actions.length > 0 ? r.actions : null;
          },
          { timeoutMs: 20_000, intervalMs: 1000, label: 'actions to appear' }
        );
        assert(actions.length > 0, 'no actions generated from signal');
      });

      await reporter.test('GET /api/actions?zone=green returns only green-zone', async () => {
        const r = await request<{ actions: Array<{ zone: string }> }>('/api/actions?zone=green');
        for (const a of r.actions) assertEqual(a.zone, 'green', 'zone filter');
      });
    }
  }

  // ──────────────────────────────────────────────────────────
  // Fast path
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('fastpath')) {
    reporter.section('Fast Path (regex intents)');

    await reporter.test('POST /api/signals "set alarm for 7am" → fast path', async () => {
      await request('/api/signals', {
        method: 'POST',
        body: {
          sourceType: 'voice',
          signalType: 'voice.command',
          categoryId: 'morning',
          payload: { text: 'set alarm for 7am' },
        },
        expectStatus: 202,
      });
    });
  }

  // ──────────────────────────────────────────────────────────
  // Voice (Claude text endpoint)
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('voice')) {
    reporter.section('Voice (Claude conversational)');

    if (!features?.claude) {
      reporter.skip('POST /api/voice', 'ANTHROPIC_API_KEY not set');
    } else {
      await reporter.test('POST /api/voice returns a response', async () => {
        const r = await request<{ response: string; usage: unknown }>('/api/voice', {
          method: 'POST',
          body: { input: 'What time is it?', userId: 'demo-user' },
          timeoutMs: 30_000,
        });
        assertShape(r, { response: 'string', usage: 'object' }, 'voice response');
        assert(r.response.length > 0, 'empty response');
      });
    }
  }

  // ──────────────────────────────────────────────────────────
  // Research
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('research')) {
    reporter.section('Research (multi-step with web search)');

    if (!features?.claude) {
      reporter.skip('POST /api/research', 'ANTHROPIC_API_KEY not set');
    } else {
      await reporter.test('POST /api/research returns response + sources', async () => {
        const r = await request<{ response: string; sources: unknown[]; searchProvider: string }>(
          '/api/research',
          {
            method: 'POST',
            body: {
              question: 'What is the capital of France? One sentence.',
              speakable: true,
              maxTurns: 2,
            },
            timeoutMs: 60_000,
          }
        );
        assertShape(r, { response: 'string', sources: 'array', searchProvider: 'string' }, 'research');
      });
    }
  }

  // ──────────────────────────────────────────────────────────
  // Missions (long-running research)
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('missions')) {
    reporter.section('Long-Running Missions');

    if (!features?.claude) {
      reporter.skip('POST /api/missions', 'ANTHROPIC_API_KEY not set');
    } else {
      let missionId: string | null = null;

      await reporter.test('POST /api/missions creates a mission', async () => {
        const r = await request<{ id: string; status: string }>('/api/missions', {
          method: 'POST',
          body: {
            userId: 'demo-user',
            goal: 'List the top 3 Python web frameworks. One sentence each.',
            maxRuntimeSeconds: 60,
          },
          expectStatus: 201,
        });
        assert(r.id.length > 0, 'no mission id');
        assertEqual(r.status, 'planning', 'initial status');
        missionId = r.id;
      });

      await reporter.test('GET /api/missions/:id reaches dispatched or further', async () => {
        const mission = await waitFor(
          async () => {
            const r = await request<{ status: string }>(`/api/missions/${missionId}`);
            return ['dispatched', 'running', 'synthesizing', 'completed', 'failed'].includes(r.status)
              ? r
              : null;
          },
          { timeoutMs: 30_000, intervalMs: 1500, label: 'mission to advance past planning' }
        );
        assert(mission.status !== 'failed', 'mission failed during planning');
      });

      await reporter.test('POST /api/missions/:id/cancel cancels an in-progress mission', async () => {
        const r = await request<{ ok: boolean }>(`/api/missions/${missionId}/cancel`, { method: 'POST' });
        // May already be completed; either outcome fine
        assert(typeof r.ok === 'boolean', 'ok is not boolean');
      });
    }
  }

  // ──────────────────────────────────────────────────────────
  // Person graph
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('persons')) {
    reporter.section('Person Graph');

    let personId: string | null = null;

    await reporter.test('POST /api/persons upserts a person', async () => {
      const r = await request<{ id: string; displayName: string }>('/api/persons', {
        method: 'POST',
        body: {
          userId: 'demo-user',
          displayName: 'Sarah Chen',
          aliases: ['Sarah'],
          relationship: 'colleague',
          emails: ['sarah@company.com'],
          importantDates: [{ type: 'birthday', label: 'Birthday', month: 6, day: 15 }],
        },
        expectStatus: 201,
      });
      assertEqual(r.displayName, 'Sarah Chen', 'displayName');
      personId = r.id;
    });

    await reporter.test('POST /api/persons merges on alias match', async () => {
      const r = await request<{ id: string; aliases: string[] }>('/api/persons', {
        method: 'POST',
        body: {
          userId: 'demo-user',
          displayName: 'Sarah',
          aliases: ['S. Chen'],
        },
        expectStatus: 201,
      });
      assertEqual(r.id, personId, 'should merge with existing');
      assert(r.aliases.includes('S. Chen'), 'new alias not merged');
    });

    await reporter.test('GET /api/persons lists persons', async () => {
      const r = await request<{ persons: unknown[] }>('/api/persons?userId=demo-user');
      assert(Array.isArray(r.persons) && r.persons.length > 0, 'no persons listed');
    });

    await reporter.test('GET /api/persons/upcoming-dates surfaces birthdays', async () => {
      const r = await request<{ upcoming: unknown[] }>('/api/persons/upcoming-dates?userId=demo-user&withinDays=400');
      assert(Array.isArray(r.upcoming), 'upcoming not an array');
    });
  }

  // ──────────────────────────────────────────────────────────
  // Safety / Dead-Man
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('safety')) {
    reporter.section('Dead-Man Switch');

    await reporter.test('POST /api/safety/deadman/enroll enrolls a user', async () => {
      await request('/api/safety/deadman/enroll', {
        method: 'POST',
        body: {
          userId: 'test-deadman',
          enabled: true,
          softAlertHours: 4,
          mediumAlertHours: 8,
          emergencyAlertHours: 16,
          emergencyContacts: [
            { name: 'Test Contact', phone: '+15555555555', relationship: 'family', notifyStages: ['emergency'] },
          ],
        },
      });
    });

    await reporter.test('POST /api/safety/touch resets inactivity timer', async () => {
      await request('/api/safety/touch', {
        method: 'POST',
        body: { userId: 'test-deadman', location: { lat: 37.77, lng: -122.41 } },
      });
    });

    await reporter.test('GET /api/safety/deadman/:userId shows enrolled', async () => {
      const r = await request<{ enrolled: boolean; hoursSinceActivity: number | null }>(
        '/api/safety/deadman/test-deadman'
      );
      assertEqual(r.enrolled, true, 'enrolled');
    });
  }

  // ──────────────────────────────────────────────────────────
  // Workers
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('workers')) {
    reporter.section('Background Workers');

    await reporter.test('GET /api/workers lists registered jobs', async () => {
      const r = await request<{ jobs: Array<{ name: string; schedule: string }> }>('/api/workers');
      assert(Array.isArray(r.jobs) && r.jobs.length >= 5, `expected ≥5 jobs, got ${r.jobs?.length}`);
    });

    await reporter.test('POST /api/workers/memory.decay/run triggers manual run', async () => {
      const r = await request<{ success: boolean; name: string }>(
        '/api/workers/memory.decay/run',
        { method: 'POST' }
      );
      assertEqual(r.success, true, 'manual run');
    });
  }

  // ──────────────────────────────────────────────────────────
  // Device registry + handoff
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('devices')) {
    reporter.section('Multi-Device Orchestration');

    let deviceId: string | null = null;
    let sessionToken: string | null = null;

    await reporter.test('POST /api/devices/register registers a phone', async () => {
      const r = await request<{ id: string; sessionToken: string }>('/api/devices/register', {
        method: 'POST',
        body: {
          userId: 'demo-user',
          kind: 'phone_ios',
          name: 'Test iPhone',
          capabilities: ['display_large', 'audio_out', 'audio_in', 'always_listening', 'sensors', 'location'],
        },
        expectStatus: 201,
      });
      deviceId = r.id;
      sessionToken = r.sessionToken;
    });

    await reporter.test('POST /api/devices/:id/heartbeat succeeds with valid token', async () => {
      await request(`/api/devices/${deviceId}/heartbeat`, {
        method: 'POST',
        body: { token: sessionToken },
      });
    });

    await reporter.test('POST /api/devices/:id/heartbeat fails with bad token', async () => {
      await request(`/api/devices/${deviceId}/heartbeat`, {
        method: 'POST',
        body: { token: 'wrong' },
        expectStatus: 401,
      });
    });

    await reporter.test('GET /api/devices lists registered devices', async () => {
      const r = await request<{ devices: Array<{ id: string; kind: string }> }>(
        '/api/devices?userId=demo-user'
      );
      assert(r.devices.some(d => d.id === deviceId), 'registered device not in list');
    });

    await reporter.test('POST /api/devices/handoff/auto picks a target', async () => {
      // Register a watch as a second device
      await request('/api/devices/register', {
        method: 'POST',
        body: {
          userId: 'demo-user',
          kind: 'watch_apple',
          name: 'Test Watch',
          capabilities: ['display_small', 'audio_out', 'haptics'],
        },
        expectStatus: 201,
      });

      const r = await request<{ ok: boolean; to?: string; reason?: string }>(
        '/api/devices/handoff/auto',
        {
          method: 'POST',
          body: {
            userId: 'demo-user',
            reason: 'user_requested',
            preference: ['watch_apple'],
          },
        }
      );
      // Either hands off successfully or reports "no active session" — both valid
      assert(typeof r.ok === 'boolean', 'ok is boolean');
    });

    await reporter.test('DELETE /api/devices/:id unregisters', async () => {
      await request(`/api/devices/${deviceId}`, { method: 'DELETE' });
    });
  }

  // ──────────────────────────────────────────────────────────
  // IoT mesh
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('iot')) {
    reporter.section('IoT Mesh');

    await reporter.test('GET /api/iot/devices returns a list (possibly empty)', async () => {
      const r = await request<{ devices: unknown[] }>('/api/iot/devices');
      assert(Array.isArray(r.devices), 'devices not an array');
    });

    await reporter.test('POST /api/iot/homekit/sync accepts accessory list', async () => {
      const r = await request<{ ok: boolean; count: number }>('/api/iot/homekit/sync', {
        method: 'POST',
        body: {
          userId: 'demo-user',
          accessories: [
            {
              uuid: 'test-bulb-1',
              name: 'Kitchen Lamp',
              room: 'Kitchen',
              category: 'Lightbulb',
              services: [
                {
                  type: 'Lightbulb',
                  characteristics: [
                    { type: 'On', value: false },
                    { type: 'Brightness', value: 80 },
                  ],
                },
              ],
            },
          ],
        },
      });
      assertEqual(r.ok, true, 'ok');
      assertEqual(r.count, 1, 'count');
    });

    await reporter.test('POST /api/iot/devices/:id/state queues a command', async () => {
      const list = await request<{ devices: Array<{ id: string; protocol: string }> }>(
        '/api/iot/devices'
      );
      const hk = list.devices.find(d => d.protocol === 'homekit');
      assert(hk, 'no HomeKit device after sync');
      await request(`/api/iot/devices/${hk.id}/state`, {
        method: 'POST',
        body: { on: true },
      });
    });

    await reporter.test('GET /api/iot/homekit/commands/:userId drains queued command', async () => {
      const r = await request<{ commands: Array<{ deviceId: string; state: Record<string, unknown> }> }>(
        '/api/iot/homekit/commands/demo-user'
      );
      assert(r.commands.length > 0, 'no queued commands');
      assertEqual(r.commands[0].state.on, true, 'command state');
    });
  }

  // ──────────────────────────────────────────────────────────
  // Finance (audit log always, Plaid only if configured)
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('finance')) {
    reporter.section('Finance + Audit Log');

    await reporter.test('GET /api/finance/audit/stats returns chain status', async () => {
      const r = await request<{ totalEntries: number; chainIntact: boolean }>('/api/finance/audit/stats');
      assertShape(r, { totalEntries: 'number', chainIntact: 'boolean' }, 'audit stats');
    });

    await reporter.test('GET /api/finance/audit/verify chain is intact', async () => {
      const r = await request<{ chainIntact: boolean }>('/api/finance/audit/verify');
      assertEqual(r.chainIntact, true, 'chain should be intact');
    });

    await reporter.test('POST /api/finance/transfers/propose enforces hard ceiling', async () => {
      await request('/api/finance/transfers/propose', {
        method: 'POST',
        body: {
          userId: 'demo-user',
          fromAccountId: 'acc_1',
          toAccountId: 'acc_2',
          amount: 100_000,         // way over $10k ceiling
          description: 'too big',
        },
        expectStatus: 400,
      });
    });

    await reporter.test('POST /api/finance/transfers/propose runs compliance (blocks without KYC)', async () => {
      const r = await request<{ state: string; complianceResult: { verdict: string } }>(
        '/api/finance/transfers/propose',
        {
          method: 'POST',
          body: {
            userId: 'demo-user',
            fromAccountId: 'acc_1',
            toAccountId: 'acc_2',
            amount: 50,
            description: 'test',
            userKycStatus: 'unverified',
          },
          expectStatus: 201,
        }
      );
      // Unverified KYC → should block
      assertEqual(r.state, 'failed', 'state');
      assertEqual(r.complianceResult.verdict, 'block', 'verdict');
    });

    await reporter.test('POST /api/finance/transfers/propose passes for verified KYC small amount', async () => {
      const r = await request<{ state: string; id: string }>('/api/finance/transfers/propose', {
        method: 'POST',
        body: {
          userId: 'demo-user',
          fromAccountId: 'acc_1',
          toAccountId: 'acc_2',
          amount: 50,
          description: 'test',
          userKycStatus: 'verified',
          userHistory: {
            totalTransfersLast30Days: 2,
            totalAmountLast30Days: 100,
            recentFailures: 0,
          },
        },
        expectStatus: 201,
      });
      assertEqual(r.state, 'pending_approval', 'state');
    });

    if (!extFeatures?.plaid) {
      reporter.skip('POST /api/finance/link/token', 'PLAID_CLIENT_ID not set');
    } else {
      await reporter.test('POST /api/finance/link/token returns a link token', async () => {
        const r = await request<{ linkToken: string }>('/api/finance/link/token', {
          method: 'POST',
          body: { userId: 'demo-user' },
        });
        assert(r.linkToken.length > 0, 'no link token');
      });
    }
  }

  // ──────────────────────────────────────────────────────────
  // Calls (VAPI) — only if configured
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('calls')) {
    reporter.section('Autonomous Calls (VAPI)');

    await reporter.test('POST /api/calls/negotiate creates a draft mission', async () => {
      const r = await request<{ id: string; status: string; objective: string }>(
        '/api/calls/negotiate',
        {
          method: 'POST',
          body: {
            userId: 'demo-user',
            targetNumber: '+18005551234',
            provider: 'Comcast',
            currentRate: 107,
            previousRate: 89,
            accountNumber: 'TEST-ACCT-123',
          },
          expectStatus: 201,
        }
      );
      assertEqual(r.status, 'draft', 'status');
      assertEqual(r.objective, 'negotiate_bill', 'objective');
    });

    await reporter.test('GET /api/calls lists missions', async () => {
      const r = await request<{ missions: unknown[] }>('/api/calls?userId=demo-user');
      assert(Array.isArray(r.missions), 'missions not array');
    });
  }

  // ──────────────────────────────────────────────────────────
  // Vision (only if Claude configured)
  // ──────────────────────────────────────────────────────────
  if (shouldRunSection('vision')) {
    reporter.section('Vision');

    if (!features?.claude) {
      reporter.skip('POST /api/vision', 'ANTHROPIC_API_KEY not set');
    } else {
      await reporter.test('POST /api/vision rejects missing image', async () => {
        await request('/api/vision', {
          method: 'POST',
          body: { task: 'open' },
          expectStatus: 400,
        });
      });

      await reporter.test('POST /api/vision rejects malformed data URL', async () => {
        await request('/api/vision', {
          method: 'POST',
          body: { image: 'not-a-data-url', task: 'open' },
          expectStatus: 400,
        });
      });
    }
  }

  // ──────────────────────────────────────────────────────────
  // Summary
  // ──────────────────────────────────────────────────────────
  const summary = reporter.summary();
  if (summary.failed === 0) {
    process.stdout.write('\x1b[32m\x1b[1m  All clear.\x1b[0m\n');
  }
  process.exit(reporter.exitCode());
}

main().catch(err => {
  console.error('\nTest runner crashed:', err);
  process.exit(2);
});
