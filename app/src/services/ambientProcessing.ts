/**
 * Ambient Processing — keep ALREADY thinking when the phone is locked.
 *
 * iOS:   Background Fetch (15-min minimum interval) + Background Audio (if AirPods)
 *        + Background Location (when relevant signals require it).
 * Android: Foreground service with a persistent notification.
 *
 * JARVIS never stopped working. We can't match that exactly on mobile
 * (OS schedulers are strict about battery) but we get close with these
 * three buckets:
 *   1. Background fetch — periodic server check-in
 *   2. Silent push notifications — server wakes the app for urgent signals
 *   3. Foreground service (Android) — continuous wake-word + sensor fusion
 *
 * This module orchestrates registration with expo-task-manager and
 * expo-background-fetch.
 */

import { Platform } from 'react-native';

type BackgroundFetchResult = 'new_data' | 'no_data' | 'failed';

interface ExpoTaskManager {
  defineTask(name: string, handler: (args: unknown) => Promise<unknown> | unknown): void;
  isTaskRegisteredAsync(name: string): Promise<boolean>;
  unregisterTaskAsync(name: string): Promise<void>;
}

interface ExpoBackgroundFetch {
  BackgroundFetchResult: { NewData: 'new_data'; NoData: 'no_data'; Failed: 'failed' };
  registerTaskAsync(name: string, opts?: { minimumInterval?: number; stopOnTerminate?: boolean; startOnBoot?: boolean }): Promise<void>;
  unregisterTaskAsync(name: string): Promise<void>;
  getStatusAsync(): Promise<number | null>;
  setMinimumIntervalAsync(seconds: number): Promise<void>;
}

function tryRequire<T>(name: string): T | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require(name) as T;
  } catch {
    return null;
  }
}

const TASK_NAME = 'already-ambient-fetch';
const MIN_INTERVAL_SECONDS = 15 * 60; // 15 min (iOS minimum)

type AmbientCallback = () => Promise<BackgroundFetchResult>;
let handler: AmbientCallback | null = null;

/**
 * Register the ambient fetch task. Call once at app boot.
 */
export async function registerAmbientProcessing(
  onTick: AmbientCallback
): Promise<{ registered: boolean; reason?: string }> {
  handler = onTick;

  const taskManager = tryRequire<ExpoTaskManager>('expo-task-manager');
  const backgroundFetch = tryRequire<ExpoBackgroundFetch>('expo-background-fetch');

  if (!taskManager || !backgroundFetch) {
    return { registered: false, reason: 'expo-task-manager / expo-background-fetch unavailable' };
  }

  try {
    taskManager.defineTask(TASK_NAME, async () => {
      if (!handler) return backgroundFetch.BackgroundFetchResult.NoData;
      try {
        const result = await handler();
        if (result === 'new_data') return backgroundFetch.BackgroundFetchResult.NewData;
        if (result === 'failed') return backgroundFetch.BackgroundFetchResult.Failed;
        return backgroundFetch.BackgroundFetchResult.NoData;
      } catch (err) {
        console.error('[Ambient] Handler threw:', err);
        return backgroundFetch.BackgroundFetchResult.Failed;
      }
    });

    const registered = await taskManager.isTaskRegisteredAsync(TASK_NAME);
    if (!registered) {
      await backgroundFetch.registerTaskAsync(TASK_NAME, {
        minimumInterval: MIN_INTERVAL_SECONDS,
        stopOnTerminate: false,
        startOnBoot: true,
      });
    }

    return { registered: true };
  } catch (err) {
    return { registered: false, reason: (err as Error).message };
  }
}

export async function unregisterAmbientProcessing(): Promise<void> {
  const taskManager = tryRequire<ExpoTaskManager>('expo-task-manager');
  const backgroundFetch = tryRequire<ExpoBackgroundFetch>('expo-background-fetch');
  if (!taskManager || !backgroundFetch) return;

  try {
    const registered = await taskManager.isTaskRegisteredAsync(TASK_NAME);
    if (registered) {
      await backgroundFetch.unregisterTaskAsync(TASK_NAME);
    }
  } catch (err) {
    console.warn('[Ambient] Unregister error:', err);
  }
}

/**
 * Default tick — fetch pending urgent signals from server.
 */
export async function defaultTick(): Promise<BackgroundFetchResult> {
  try {
    const apiBase = process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3001';
    const res = await fetch(`${apiBase}/api/actions?zone=yellow&status=awaiting_review`);
    if (!res.ok) return 'failed';
    const data = (await res.json()) as { actions?: Array<unknown> };
    return (data.actions?.length ?? 0) > 0 ? 'new_data' : 'no_data';
  } catch {
    return 'failed';
  }
}
