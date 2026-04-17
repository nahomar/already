/**
 * AirPods-native Continuous Listening.
 *
 * The H2 chip in AirPods Pro 2+ allows apps with an active audio session
 * to keep the mic hot without draining iPhone battery — JARVIS-equivalent
 * "always listening" without the phone having to be foreground.
 *
 * Apple gates this behind:
 *   - AVAudioSession category .playAndRecord
 *   - Background Audio entitlement in Info.plist
 *   - AVAudioSession.setPreferredInputNumberOfChannels(1)
 *   - Bluetooth Low Energy discovery of AirPods model
 *
 * This service provides a TypeScript interface the native module can fulfill.
 * Android equivalent: BluetoothHeadset + MediaSession (less restrictive).
 *
 * Without the native module we stub cleanly — wake word still works when
 * the app is foreground via the microphone API.
 */

import { Platform } from 'react-native';
import { EventEmitter } from 'events';

export type AirPodsModel = 'airpods_pro_2' | 'airpods_4' | 'airpods_max' | 'other' | 'none';

export interface AirPodsStatus {
  connected: boolean;
  model: AirPodsModel;
  inEar: boolean;                 // both pods in ear
  batteryLeft: number | null;     // 0-1
  batteryRight: number | null;
  listeningEnabled: boolean;      // continuous listening mode active
}

interface NativeAirPodsModule {
  getStatus(): Promise<AirPodsStatus>;
  startContinuousListening(): Promise<void>;
  stopContinuousListening(): Promise<void>;
  onStatusChange(cb: (s: AirPodsStatus) => void): () => void;
  isSupported(): boolean;
}

function loadNative(): NativeAirPodsModule | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../native/airpods');
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

class AirPodsListenerService extends EventEmitter {
  private native: NativeAirPodsModule | null = null;
  private status: AirPodsStatus = {
    connected: false,
    model: 'none',
    inEar: false,
    batteryLeft: null,
    batteryRight: null,
    listeningEnabled: false,
  };
  private unsubscribe: (() => void) | null = null;

  constructor() {
    super();
    this.native = loadNative();
  }

  isSupported(): boolean {
    return Boolean(this.native?.isSupported());
  }

  getStatus(): AirPodsStatus {
    return { ...this.status };
  }

  async refreshStatus(): Promise<AirPodsStatus> {
    if (!this.native) return this.status;
    try {
      this.status = await this.native.getStatus();
      this.emit('status', this.status);
    } catch (err) {
      console.warn('[AirPods] Status refresh failed:', err);
    }
    return this.status;
  }

  async enableContinuousListening(): Promise<boolean> {
    if (!this.native) {
      console.warn('[AirPods] Native module unavailable — stub mode');
      return false;
    }
    try {
      await this.native.startContinuousListening();
      this.status.listeningEnabled = true;

      // Subscribe to status updates
      if (!this.unsubscribe) {
        this.unsubscribe = this.native.onStatusChange(s => {
          this.status = s;
          this.emit('status', s);

          // If user takes AirPods out, stop listening to save battery
          if (!s.inEar && this.status.listeningEnabled) {
            void this.disableContinuousListening();
          }
        });
      }

      return true;
    } catch (err) {
      console.error('[AirPods] Enable failed:', err);
      return false;
    }
  }

  async disableContinuousListening(): Promise<void> {
    if (!this.native) return;
    try {
      await this.native.stopContinuousListening();
    } catch (err) {
      console.warn('[AirPods] Disable failed:', err);
    }
    this.status.listeningEnabled = false;
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  }
}

export const airpods = new AirPodsListenerService();
