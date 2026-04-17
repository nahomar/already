/**
 * Apple Watch / Wear OS Companion.
 *
 * The wrist is the ideal surface for ALREADY's ambient glance:
 *   - Next action card ("Leaving in 12 min")
 *   - Tap-to-approve for pending YELLOW-zone actions
 *   - Haptic taps for urgent signals
 *   - Voice trigger for when the phone is pocketed
 *
 * Architecture:
 *   - iOS: WatchConnectivity (WCSession) between phone + watch
 *   - Android: Wearable Data Layer API
 *
 * The actual watch app is a separate native target:
 *   - iOS: app/ios/ALREADYWatch (SwiftUI + WatchKit)
 *   - Android: a `wearable` module in the Android project
 *
 * This file is the JavaScript bridge on the PHONE side. It syncs state
 * to the watch and receives commands back (approve/dismiss taps).
 */

import { Platform } from 'react-native';
import { EventEmitter } from 'events';

export interface WatchSyncPayload {
  pendingApprovals: Array<{ id: string; icon: string; title: string }>;
  nextAction?: { icon: string; title: string; timeRemaining?: string };
  screenTimeSavedMinutes: number;
  modeLabel: string;
}

export type WatchCommand =
  | { type: 'approve'; actionId: string }
  | { type: 'dismiss'; actionId: string }
  | { type: 'wake' }
  | { type: 'mode_change'; mode: string };

interface NativeWatchModule {
  isWatchReachable(): Promise<boolean>;
  sendState(payload: WatchSyncPayload): Promise<void>;
  onCommand(cb: (cmd: WatchCommand) => void): () => void;
  isSupported(): boolean;
}

function loadNative(): NativeWatchModule | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../native/watch');
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

class WatchCompanionService extends EventEmitter {
  private native: NativeWatchModule | null = null;
  private unsubscribe: (() => void) | null = null;
  private lastSyncedAt = 0;
  private pendingPayload: WatchSyncPayload | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    super();
    this.native = loadNative();
  }

  isSupported(): boolean {
    return Boolean(this.native?.isSupported());
  }

  async isReachable(): Promise<boolean> {
    if (!this.native) return false;
    try {
      return await this.native.isWatchReachable();
    } catch {
      return false;
    }
  }

  /**
   * Sync state to the watch. Throttled to avoid flooding WCSession.
   */
  sync(payload: WatchSyncPayload): void {
    if (!this.native) return;

    this.pendingPayload = payload;

    if (this.flushTimer) return;
    // Debounce ~500ms — watch updates are cheap but not instant.
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      const toSend = this.pendingPayload;
      this.pendingPayload = null;
      if (toSend) void this.flushSync(toSend);
    }, 500);
  }

  private async flushSync(payload: WatchSyncPayload): Promise<void> {
    if (!this.native) return;
    try {
      await this.native.sendState(payload);
      this.lastSyncedAt = Date.now();
      this.emit('synced', payload);
    } catch (err) {
      console.warn('[Watch] Sync failed:', err);
    }
  }

  /**
   * Subscribe to command events from the watch.
   * onCommand is called when the user taps approve/dismiss on the watch.
   */
  subscribe(onCommand: (cmd: WatchCommand) => void): () => void {
    if (!this.native) return () => {};
    this.unsubscribe = this.native.onCommand(cmd => {
      this.emit('command', cmd);
      onCommand(cmd);
    });
    return this.unsubscribe;
  }

  teardown(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  }

  getLastSyncedAt(): number {
    return this.lastSyncedAt;
  }
}

export const watchCompanion = new WatchCompanionService();
