/**
 * Dead-Man's Switch — the safety feature for people living alone.
 *
 * Tracks user activity (any API call, any signal, any interaction). If a
 * user hasn't been seen for longer than their configured threshold, we:
 *
 *   1. Stage 1 (soft alert, default 4 hours): voice prompt "Are you okay?"
 *   2. Stage 2 (medium alert, default 8 hours): push notification + SMS
 *   3. Stage 3 (emergency, default 16 hours): alert emergency contacts
 *      with last known location
 *
 * Works as a silent background watchdog — the user never has to think
 * about it. This is the feature that drives adoption among families
 * with elderly parents (from the Apr 14 conversation).
 *
 * Integrated with the worker system: the `deadMan.check` cron job calls
 * `checkAllUsers()` every 5 minutes.
 */

import { EventEmitter } from 'events';

export type AlertStage = 'soft' | 'medium' | 'emergency';

export interface DeadManConfig {
  userId: string;
  enabled: boolean;
  softAlertHours: number;
  mediumAlertHours: number;
  emergencyAlertHours: number;
  emergencyContacts: EmergencyContact[];
  lastKnownLocation?: { lat: number; lng: number; timestamp: string };
}

export interface EmergencyContact {
  name: string;
  phone?: string;
  email?: string;
  relationship: string;
  notifyStages: AlertStage[];
}

interface UserActivityRecord {
  userId: string;
  lastActivityAt: number;          // epoch ms
  lastAlertStage: AlertStage | null;
  config: DeadManConfig;
}

class DeadManSwitchService extends EventEmitter {
  private users = new Map<string, UserActivityRecord>();

  /** Register a user with their dead-man configuration. */
  enroll(config: DeadManConfig): void {
    this.users.set(config.userId, {
      userId: config.userId,
      lastActivityAt: Date.now(),
      lastAlertStage: null,
      config,
    });
    console.log(`[DeadMan] Enrolled ${config.userId}`);
  }

  unenroll(userId: string): void {
    this.users.delete(userId);
  }

  isEnrolled(userId: string): boolean {
    return this.users.has(userId);
  }

  /** Record activity — call this on any user interaction. */
  touch(userId: string, location?: { lat: number; lng: number }): void {
    const record = this.users.get(userId);
    if (!record) return;

    record.lastActivityAt = Date.now();
    record.lastAlertStage = null; // reset alert state on activity

    if (location) {
      record.config.lastKnownLocation = {
        ...location,
        timestamp: new Date().toISOString(),
      };
    }
  }

  /** Check a specific user. Emits 'alert' if threshold crossed. */
  async checkUser(userId: string): Promise<void> {
    const record = this.users.get(userId);
    if (!record || !record.config.enabled) return;

    const hoursSinceActivity = (Date.now() - record.lastActivityAt) / (1000 * 60 * 60);
    const { softAlertHours, mediumAlertHours, emergencyAlertHours } = record.config;

    let stage: AlertStage | null = null;
    if (hoursSinceActivity >= emergencyAlertHours) stage = 'emergency';
    else if (hoursSinceActivity >= mediumAlertHours) stage = 'medium';
    else if (hoursSinceActivity >= softAlertHours) stage = 'soft';

    if (!stage) return;

    // Don't re-fire the same stage
    if (record.lastAlertStage === stage) return;

    // Only escalate, never downgrade
    const stageOrder: AlertStage[] = ['soft', 'medium', 'emergency'];
    if (
      record.lastAlertStage &&
      stageOrder.indexOf(stage) <= stageOrder.indexOf(record.lastAlertStage)
    ) {
      return;
    }

    record.lastAlertStage = stage;

    const contacts = record.config.emergencyContacts.filter(c =>
      c.notifyStages.includes(stage)
    );

    this.emit('alert', {
      userId,
      stage,
      hoursSinceActivity,
      lastKnownLocation: record.config.lastKnownLocation,
      contacts,
    });

    console.warn(
      `[DeadMan] ${stage.toUpperCase()} alert: ${userId} inactive ${hoursSinceActivity.toFixed(1)}h`
    );
  }

  async checkAllUsers(): Promise<void> {
    for (const userId of this.users.keys()) {
      await this.checkUser(userId);
    }
  }

  getStatus(userId: string): {
    enrolled: boolean;
    lastActivityAt: string | null;
    hoursSinceActivity: number | null;
    currentStage: AlertStage | null;
  } {
    const record = this.users.get(userId);
    if (!record) {
      return {
        enrolled: false,
        lastActivityAt: null,
        hoursSinceActivity: null,
        currentStage: null,
      };
    }

    const hoursSinceActivity = (Date.now() - record.lastActivityAt) / (1000 * 60 * 60);
    return {
      enrolled: true,
      lastActivityAt: new Date(record.lastActivityAt).toISOString(),
      hoursSinceActivity: Math.round(hoursSinceActivity * 100) / 100,
      currentStage: record.lastAlertStage,
    };
  }
}

export const deadManSwitch = new DeadManSwitchService();

// Default wiring: log alerts to console.
// In production, wire to SMS (Twilio) + email (SendGrid) + push notifications.
deadManSwitch.on('alert', (event) => {
  console.error('[DeadMan] ALERT EVENT:', JSON.stringify(event, null, 2));
  // TODO: Twilio.sendSMS(contact.phone, `${event.userId} hasn't been active for ${event.hoursSinceActivity}h`)
});
