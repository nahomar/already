/**
 * Device Handoff — migrate an active session between devices.
 *
 * Scenarios we support:
 *
 *   1. Phone → Watch
 *      User's phone is pocketed. They raise their wrist and say "Already".
 *      The wake word fires on the watch; we migrate the session so the
 *      watch renders the response and receives approvals.
 *
 *   2. Phone → CarPlay
 *      User gets in the car. CarPlay connects. Any TTS output switches to
 *      the car stereo. Approvals surface as CarPlay templates.
 *
 *   3. Any → Desktop (browser extension)
 *      User opens laptop. Pending YELLOW actions now show in the browser
 *      side panel. Phone notifications suppressed.
 *
 *   4. Battery-low migration
 *      Phone below 10% → the session automatically migrates to any
 *      always-on secondary (watch, desktop, home hub) if available.
 */

import { deviceRegistry, Capability, DeviceKind } from './deviceRegistry';
import { sessions, sessionEvents } from './session';

export type HandoffReason =
  | 'wake_on_device'
  | 'carplay_connected'
  | 'desktop_active'
  | 'battery_low'
  | 'user_requested'
  | 'device_offline';

export interface HandoffRequest {
  userId: string;
  toDeviceId: string;
  reason: HandoffReason;
}

class HandoffService {
  async execute(request: HandoffRequest): Promise<{ ok: boolean; reason?: string }> {
    const session = sessions.getOrCreate(request.userId);
    const previousDevice = session.boundDeviceId;

    // Verify the target device is online + has the capabilities we need
    const targetCaps: Capability[] = this.requiredCapsForSession(session.mode);
    const deviceList = deviceRegistry.listForUser(request.userId);
    const target = deviceList.find(d => d.id === request.toDeviceId);

    if (!target) {
      return { ok: false, reason: 'Target device not registered' };
    }
    if (!target.online) {
      return { ok: false, reason: 'Target device offline' };
    }
    for (const cap of targetCaps) {
      if (!target.capabilities.includes(cap)) {
        return { ok: false, reason: `Target missing capability: ${cap}` };
      }
    }

    sessions.rebind(request.userId, request.toDeviceId);

    sessionEvents.emit('handoff.completed', {
      userId: request.userId,
      from: previousDevice,
      to: request.toDeviceId,
      reason: request.reason,
    });

    return { ok: true };
  }

  /**
   * Automatically pick + hand off when a triggering condition fires.
   */
  async autoHandoff(
    userId: string,
    reason: HandoffReason,
    preference: DeviceKind[] = []
  ): Promise<{ ok: boolean; to?: string; reason?: string }> {
    const session = sessions.get(userId);
    if (!session) return { ok: false, reason: 'No active session' };

    const required = this.requiredCapsForSession(session.mode);
    const best = deviceRegistry.pickBestForOutput(userId, required, preference);

    if (!best) return { ok: false, reason: 'No suitable device online' };
    if (best.id === session.boundDeviceId) return { ok: false, reason: 'Already on best device' };

    const result = await this.execute({ userId, toDeviceId: best.id, reason });
    return { ...result, to: best.id };
  }

  private requiredCapsForSession(mode: string): Capability[] {
    switch (mode) {
      case 'speaking':
        return ['audio_out'];
      case 'listening':
        return ['audio_in'];
      case 'thinking':
      case 'idle':
        return [];
      default:
        return [];
    }
  }
}

export const handoff = new HandoffService();
