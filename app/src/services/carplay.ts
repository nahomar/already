/**
 * CarPlay / Android Auto bridge.
 *
 * In the car, JARVIS is voice-only. The phone screen locks, the car stereo
 * plays ALREADY's voice, and the user can issue commands through the car
 * mic or steering wheel button.
 *
 * CarPlay is gated by Apple — apps must apply and be approved into one of
 * a handful of categories (Communication, Navigation, Audio). ALREADY fits
 * "Communication" (voice assistant).
 *
 * Implementation requires a native CarPlay scene delegate in Swift and
 * a corresponding CarPlay entitlement. We expose a clean TS interface
 * that the native bridge implements.
 *
 * Android Auto: less restrictive, but also requires a separate service
 * (MediaBrowserService or CarAppService).
 *
 * Setup:
 *   1. Apply for CarPlay entitlement at developer.apple.com/contact/carplay
 *   2. Add CPTemplateApplicationSceneDelegate in Swift
 *   3. Add UISceneConfigurations in Info.plist
 *   4. For Android Auto: CarAppService + automotive.xml
 */

import { Platform } from 'react-native';
import { EventEmitter } from 'events';

export interface CarConnection {
  connected: boolean;
  platform: 'carplay' | 'android_auto' | 'none';
  isDriving: boolean;    // inferred from speed
}

export interface CarTemplate {
  type: 'list' | 'alert' | 'grid' | 'information';
  title: string;
  items?: Array<{ id: string; text: string; subtitle?: string; icon?: string }>;
  primaryAction?: { id: string; label: string };
  secondaryAction?: { id: string; label: string };
}

export type CarEvent =
  | { type: 'connected'; platform: 'carplay' | 'android_auto' }
  | { type: 'disconnected' }
  | { type: 'template_action'; templateId: string; actionId: string }
  | { type: 'voice_button' };  // steering-wheel voice button pressed

interface NativeCarModule {
  getConnection(): Promise<CarConnection>;
  presentTemplate(template: CarTemplate): Promise<string>; // returns templateId
  dismissTemplate(templateId: string): Promise<void>;
  onEvent(cb: (e: CarEvent) => void): () => void;
  isSupported(): boolean;
}

function loadNative(): NativeCarModule | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../native/carplay');
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

class CarPlayService extends EventEmitter {
  private native: NativeCarModule | null = null;
  private unsubscribe: (() => void) | null = null;
  private connection: CarConnection = { connected: false, platform: 'none', isDriving: false };

  constructor() {
    super();
    this.native = loadNative();
  }

  isSupported(): boolean {
    return Boolean(this.native?.isSupported());
  }

  async refresh(): Promise<CarConnection> {
    if (!this.native) return this.connection;
    try {
      this.connection = await this.native.getConnection();
    } catch (err) {
      console.warn('[CarPlay] Refresh failed:', err);
    }
    return this.connection;
  }

  getConnection(): CarConnection {
    return { ...this.connection };
  }

  /**
   * Present a CarPlay template (a list, alert, or grid).
   * Returns the template ID so you can dismiss it later.
   */
  async presentTemplate(template: CarTemplate): Promise<string | null> {
    if (!this.native) return null;
    try {
      const id = await this.native.presentTemplate(template);
      return id;
    } catch (err) {
      console.warn('[CarPlay] Present failed:', err);
      return null;
    }
  }

  async dismissTemplate(templateId: string): Promise<void> {
    if (!this.native) return;
    try {
      await this.native.dismissTemplate(templateId);
    } catch (err) {
      console.warn('[CarPlay] Dismiss failed:', err);
    }
  }

  /**
   * Subscribe to car events (connection changes, template taps, voice button).
   */
  subscribe(cb: (e: CarEvent) => void): () => void {
    if (!this.native) return () => {};
    this.unsubscribe = this.native.onEvent(e => {
      if (e.type === 'connected') {
        this.connection = { ...this.connection, connected: true, platform: e.platform };
      } else if (e.type === 'disconnected') {
        this.connection = { ...this.connection, connected: false, platform: 'none' };
      }
      this.emit('event', e);
      cb(e);
    });
    return this.unsubscribe;
  }

  teardown(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  }
}

export const carplay = new CarPlayService();
