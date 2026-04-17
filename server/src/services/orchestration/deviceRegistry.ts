/**
 * Device Registry — which devices are active per user.
 *
 * JARVIS unified Tony's phone, watch, HUD, suit, and mansion into one
 * consciousness. We approximate: every device (phone, watch, car, browser,
 * desktop, home hub) registers with its capabilities. The orchestrator
 * picks the best device for each output.
 *
 * Examples:
 *   - User is driving → output goes to CarPlay audio, not phone screen
 *   - Phone dies → session migrates to watch
 *   - User walks in front door → handoff from phone to home speaker
 *   - Desktop is active → notifications suppressed on phone
 */

import { v4 as uuidv4 } from 'uuid';

export type DeviceKind =
  | 'phone_ios'
  | 'phone_android'
  | 'watch_apple'
  | 'watch_wear'
  | 'tablet_ios'
  | 'tablet_android'
  | 'desktop_mac'
  | 'desktop_windows'
  | 'browser_chrome'
  | 'browser_safari'
  | 'carplay'
  | 'android_auto'
  | 'home_hub'
  | 'airpods';

export type Capability =
  | 'display_large'        // screen >= 5" (phone, tablet, desktop)
  | 'display_small'        // watch, dynamic island, car head unit
  | 'display_ambient'      // always-on widget / live activity
  | 'audio_out'
  | 'audio_in'             // has mic
  | 'always_listening'     // wake word capable
  | 'network'
  | 'background_tasks'
  | 'sensors'
  | 'camera'
  | 'location'
  | 'haptics'
  | 'iot_coordinator';     // can control home devices

export interface DeviceRegistration {
  id: string;
  userId: string;
  kind: DeviceKind;
  name: string;
  capabilities: Set<Capability>;
  lastSeenAt: number;
  sessionToken: string;
  metadata: Record<string, unknown>;
}

export interface DeviceSnapshot {
  id: string;
  kind: DeviceKind;
  name: string;
  capabilities: Capability[];
  lastSeenAt: string;
  online: boolean;
}

const STALE_MS = 90 * 1000; // 90s without heartbeat → offline

class DeviceRegistryService {
  private devices = new Map<string, DeviceRegistration>(); // deviceId → registration
  private byUser = new Map<string, Set<string>>();         // userId → Set<deviceId>

  register(input: Omit<DeviceRegistration, 'id' | 'lastSeenAt' | 'sessionToken'>): DeviceRegistration {
    const id = uuidv4();
    const registration: DeviceRegistration = {
      ...input,
      id,
      lastSeenAt: Date.now(),
      sessionToken: uuidv4(),
    };

    this.devices.set(id, registration);
    let userDevices = this.byUser.get(input.userId);
    if (!userDevices) {
      userDevices = new Set();
      this.byUser.set(input.userId, userDevices);
    }
    userDevices.add(id);

    console.log(`[Devices] ${input.userId} registered ${input.kind} (${input.name})`);
    return registration;
  }

  heartbeat(deviceId: string, token: string): boolean {
    const d = this.devices.get(deviceId);
    if (!d || d.sessionToken !== token) return false;
    d.lastSeenAt = Date.now();
    return true;
  }

  unregister(deviceId: string): void {
    const d = this.devices.get(deviceId);
    if (!d) return;
    this.devices.delete(deviceId);
    this.byUser.get(d.userId)?.delete(deviceId);
  }

  listForUser(userId: string): DeviceSnapshot[] {
    const ids = this.byUser.get(userId) ?? new Set<string>();
    const now = Date.now();

    return Array.from(ids)
      .map(id => this.devices.get(id))
      .filter((d): d is DeviceRegistration => d !== undefined)
      .map(d => ({
        id: d.id,
        kind: d.kind,
        name: d.name,
        capabilities: Array.from(d.capabilities),
        lastSeenAt: new Date(d.lastSeenAt).toISOString(),
        online: now - d.lastSeenAt < STALE_MS,
      }));
  }

  /**
   * Pick the best device for a given output requirement.
   * Scoring: online + has all required capabilities + preferred kind weight.
   */
  pickBestForOutput(
    userId: string,
    required: Capability[],
    preference: DeviceKind[] = []
  ): DeviceRegistration | null {
    const ids = this.byUser.get(userId) ?? new Set<string>();
    const now = Date.now();

    const candidates = Array.from(ids)
      .map(id => this.devices.get(id))
      .filter((d): d is DeviceRegistration => d !== undefined)
      .filter(d => now - d.lastSeenAt < STALE_MS)
      .filter(d => required.every(c => d.capabilities.has(c)));

    if (candidates.length === 0) return null;

    let best: { device: DeviceRegistration; score: number } | null = null;
    for (const d of candidates) {
      const prefScore = preference.indexOf(d.kind);
      const score =
        (prefScore === -1 ? 0 : preference.length - prefScore) * 100 +
        d.capabilities.size +
        (now - d.lastSeenAt < 10_000 ? 10 : 0); // recency bonus

      if (!best || score > best.score) {
        best = { device: d, score };
      }
    }

    return best?.device ?? null;
  }

  /** Mark stale devices as offline (call periodically from a worker). */
  sweepStale(): number {
    const now = Date.now();
    let removed = 0;
    for (const [id, d] of this.devices) {
      if (now - d.lastSeenAt > STALE_MS * 10) {
        this.unregister(id);
        removed += 1;
      }
    }
    return removed;
  }
}

export const deviceRegistry = new DeviceRegistryService();
