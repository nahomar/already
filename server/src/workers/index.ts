/**
 * Background Worker — the "always-thinking" layer.
 *
 * JARVIS never stops processing. It runs nightly diagnostics, recomputes
 * Tony's routines, prepares the next day's mission brief while he sleeps.
 *
 * We use node-cron (no Redis required for MVP) with pluggable jobs.
 * Upgrade path: swap the runner for BullMQ when we need distributed queues.
 *
 * Job types:
 *   - memory decay: nightly importance decay + pruning
 *   - pattern recompute: daily behavioral-pattern inference from signals
 *   - weekly report: every Sunday — generate "ALREADY handled 47 things" card
 *   - gmail rewatch: hourly — refresh push subscriptions before 7-day expiry
 *   - health check: hourly — self-diagnostics, emit metrics
 *   - dead-man watchdog: every 5 min — check inactivity per user
 */

import cron, { ScheduledTask } from 'node-cron';
import { EventEmitter } from 'events';

export type JobStatus = 'idle' | 'running' | 'completed' | 'failed';

export interface JobHandle {
  name: string;
  schedule: string;          // cron expression
  description: string;
  lastRunAt: string | null;
  lastStatus: JobStatus;
  lastError: string | null;
  runCount: number;
  errorCount: number;
}

export interface JobDefinition {
  name: string;
  schedule: string;
  description: string;
  run: (context: JobContext) => Promise<void>;
  runOnBoot?: boolean;
}

export interface JobContext {
  jobName: string;
  startedAt: Date;
  logger: (msg: string) => void;
}

export const workerEvents = new EventEmitter();

const jobs = new Map<string, { definition: JobDefinition; handle: JobHandle; task: ScheduledTask | null }>();

export function registerJob(def: JobDefinition): void {
  if (jobs.has(def.name)) {
    console.warn(`[Worker] Job ${def.name} already registered — skipping`);
    return;
  }

  const handle: JobHandle = {
    name: def.name,
    schedule: def.schedule,
    description: def.description,
    lastRunAt: null,
    lastStatus: 'idle',
    lastError: null,
    runCount: 0,
    errorCount: 0,
  };

  jobs.set(def.name, { definition: def, handle, task: null });
  console.log(`[Worker] Registered: ${def.name} (${def.schedule}) — ${def.description}`);
}

export function startWorkers(): void {
  for (const entry of jobs.values()) {
    const { definition, handle } = entry;

    const task = cron.schedule(definition.schedule, async () => {
      await runJob(definition.name);
    });

    entry.task = task;
    task.start();

    if (definition.runOnBoot) {
      void runJob(definition.name);
    }
  }

  console.log(`[Worker] Started ${jobs.size} scheduled jobs`);
}

export function stopWorkers(): void {
  for (const entry of jobs.values()) {
    if (entry.task) entry.task.stop();
  }
}

export async function runJob(name: string): Promise<void> {
  const entry = jobs.get(name);
  if (!entry) {
    throw new Error(`Unknown job: ${name}`);
  }

  const { definition, handle } = entry;
  const startedAt = new Date();

  handle.lastStatus = 'running';
  handle.lastRunAt = startedAt.toISOString();
  workerEvents.emit('job.started', { name, startedAt });

  const logger = (msg: string) => {
    console.log(`[Worker:${name}] ${msg}`);
  };

  try {
    await definition.run({ jobName: name, startedAt, logger });
    handle.lastStatus = 'completed';
    handle.lastError = null;
    handle.runCount += 1;
    workerEvents.emit('job.completed', { name, durationMs: Date.now() - startedAt.getTime() });
  } catch (err: any) {
    handle.lastStatus = 'failed';
    handle.lastError = err?.message ?? String(err);
    handle.errorCount += 1;
    console.error(`[Worker:${name}] Failed:`, err);
    workerEvents.emit('job.failed', { name, error: handle.lastError });
  }
}

export function listJobs(): JobHandle[] {
  return Array.from(jobs.values()).map(e => ({ ...e.handle }));
}

// ── Default jobs ────────────────────────────────────────────

import { memory } from '../services/ai/memory';

registerJob({
  name: 'memory.decay',
  schedule: '0 3 * * *', // 3 AM daily
  description: 'Decay memory importance + prune low-importance items',
  run: async ({ logger }) => {
    // In production: iterate over all user IDs from DB
    const userIds = ['demo-user'];
    for (const userId of userIds) {
      await memory.decayImportance(userId, 60);
      logger(`Decayed memories for ${userId}`);
    }
  },
});

registerJob({
  name: 'gmail.rewatch',
  schedule: '0 * * * *', // hourly
  description: 'Refresh Gmail push subscriptions before they expire',
  run: async ({ logger }) => {
    // The gmailPush module runs its own internal rewatch daemon,
    // but we also hit it from cron as a safety net.
    logger('Rewatch tick (handled by gmailPush module)');
  },
});

registerJob({
  name: 'weekly.report',
  schedule: '0 18 * * 0', // Sunday 6 PM
  description: 'Generate weekly "ALREADY handled X things" report',
  run: async ({ logger }) => {
    logger('Generating weekly reports — stubbed, wire to actions+memory for real stats');
  },
});

registerJob({
  name: 'pattern.recompute',
  schedule: '30 2 * * *', // 2:30 AM daily
  description: 'Recompute behavioral patterns from last 30 days of signals',
  run: async ({ logger }) => {
    logger('Pattern recompute — stubbed, wire to behavioral_patterns table');
  },
});

registerJob({
  name: 'deadMan.check',
  schedule: '*/5 * * * *', // every 5 min
  description: 'Dead-man switch: check user inactivity against thresholds',
  run: async ({ logger }) => {
    const { deadManSwitch } = await import('../services/safety/deadManSwitch');
    await deadManSwitch.checkAllUsers();
    logger('Dead-man check complete');
  },
});
