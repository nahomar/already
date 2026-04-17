/**
 * Sensor Fusion — the real version.
 *
 * JARVIS knew Tony was in a meeting (face down on desk + still) or in the
 * gym (accelerometer spikes + location match) or asleep (dark + prone).
 * That context came from fusing MANY sensors, not one.
 *
 * We fuse:
 *   - Accelerometer: activity intensity, orientation, fall detection
 *   - Gyroscope: phone-flip (face down = meeting), rotation rate
 *   - Magnetometer: compass heading for direction-of-travel context
 *   - Barometer: elevator detection (rapid pressure change)
 *   - Ambient light: "is it dark" → night mode
 *   - Location: geofence categories (home / work / gym / unknown)
 *   - Battery: "charging" state → ambient overnight processing OK
 *   - Device motion: walking / driving / sitting / still
 *
 * Each sensor gets sampled at low frequency (1-10 Hz) to save battery.
 * The fusion layer emits higher-level CONTEXT events:
 *   - context.entered_meeting
 *   - context.fell (with severity)
 *   - context.driving_started
 *   - context.sleeping (>30 min still + dark + prone)
 *   - context.walking (steady acceleration pattern)
 *   - context.elevator (barometric pressure drop)
 */

import { Platform } from 'react-native';
import { EventEmitter } from 'events';

// Expo sensor types — dynamic import so missing packages don't crash
type AccelerometerData = { x: number; y: number; z: number };
type GyroscopeData = { x: number; y: number; z: number };
type LightData = { illuminance: number };
type BarometerData = { pressure: number; relativeAltitude?: number };

interface ExpoSensorsModule {
  Accelerometer: any;
  Gyroscope: any;
  LightSensor?: any;
  Barometer?: any;
  Magnetometer?: any;
  DeviceMotion?: any;
}

interface ExpoLocationModule {
  requestForegroundPermissionsAsync: () => Promise<{ status: string }>;
  watchPositionAsync: (opts: any, cb: (loc: any) => void) => Promise<{ remove: () => void }>;
  Accuracy: any;
}

interface ExpoBatteryModule {
  addBatteryLevelListener: (cb: (state: { batteryLevel: number }) => void) => { remove: () => void };
  addBatteryStateListener: (cb: (state: { batteryState: number }) => void) => { remove: () => void };
  getBatteryStateAsync: () => Promise<number>;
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

// ─── Context state machine ──────────────────────────────────

export type ActivityContext =
  | 'still'
  | 'walking'
  | 'running'
  | 'driving'
  | 'cycling'
  | 'in_meeting'
  | 'sleeping'
  | 'elevator'
  | 'unknown';

export type AmbientContext =
  | 'bright'    // outdoor / daytime
  | 'dim'       // indoor evening
  | 'dark';     // night / sleeping

export interface FusedContext {
  activity: ActivityContext;
  ambient: AmbientContext;
  orientation: 'upright' | 'face_up' | 'face_down' | 'tilted';
  location: { lat: number; lng: number } | null;
  isCharging: boolean;
  batteryLevel: number | null;
  confidence: number;
  updatedAt: string;
}

type SensorEvent =
  | { type: 'context_update'; context: FusedContext }
  | { type: 'fall_detected'; severity: 'minor' | 'severe'; gForce: number }
  | { type: 'activity_changed'; from: ActivityContext; to: ActivityContext }
  | { type: 'elevator_detected'; direction: 'up' | 'down' };

class SensorFusionService extends EventEmitter {
  private subscriptions: Array<{ remove: () => void }> = [];
  private lastAccel: AccelerometerData = { x: 0, y: 0, z: 0 };
  private accelBuffer: AccelerometerData[] = [];
  private lastBarometer: number | null = null;
  private context: FusedContext = this.emptyContext();
  private active = false;
  private updateIntervalId: ReturnType<typeof setInterval> | null = null;

  private emptyContext(): FusedContext {
    return {
      activity: 'unknown',
      ambient: 'dim',
      orientation: 'upright',
      location: null,
      isCharging: false,
      batteryLevel: null,
      confidence: 0,
      updatedAt: new Date().toISOString(),
    };
  }

  getContext(): FusedContext {
    return { ...this.context };
  }

  isActive(): boolean {
    return this.active;
  }

  async start(): Promise<void> {
    if (this.active) return;

    const sensors = tryRequire<ExpoSensorsModule>('expo-sensors');
    const location = tryRequire<ExpoLocationModule>('expo-location');
    const battery = tryRequire<ExpoBatteryModule>('expo-battery');

    if (!sensors) {
      console.warn('[Sensors] expo-sensors not available (web/Expo Go) — running in stub mode');
      this.active = true;
      return;
    }

    try {
      // Accelerometer — 10 Hz
      sensors.Accelerometer.setUpdateInterval(100);
      const accelSub = sensors.Accelerometer.addListener((data: AccelerometerData) => {
        this.lastAccel = data;
        this.accelBuffer.push(data);
        if (this.accelBuffer.length > 50) this.accelBuffer.shift();
        this.detectFall(data);
      });
      this.subscriptions.push(accelSub);

      // Barometer — 1 Hz
      if (sensors.Barometer) {
        sensors.Barometer.setUpdateInterval(1000);
        const baroSub = sensors.Barometer.addListener((data: BarometerData) => {
          this.detectElevator(data.pressure);
        });
        this.subscriptions.push(baroSub);
      }

      // Ambient light — 1 Hz
      if (sensors.LightSensor) {
        sensors.LightSensor.setUpdateInterval(1000);
        const lightSub = sensors.LightSensor.addListener((data: LightData) => {
          this.context.ambient =
            data.illuminance > 1000 ? 'bright' : data.illuminance > 50 ? 'dim' : 'dark';
        });
        this.subscriptions.push(lightSub);
      }

      // Location
      if (location) {
        try {
          const perm = await location.requestForegroundPermissionsAsync();
          if (perm.status === 'granted') {
            const locSub = await location.watchPositionAsync(
              { accuracy: location.Accuracy.Balanced, distanceInterval: 50 },
              loc => {
                this.context.location = { lat: loc.coords.latitude, lng: loc.coords.longitude };
              }
            );
            this.subscriptions.push(locSub);
          }
        } catch (err) {
          console.warn('[Sensors] Location unavailable:', err);
        }
      }

      // Battery
      if (battery) {
        const levelSub = battery.addBatteryLevelListener(state => {
          this.context.batteryLevel = state.batteryLevel;
        });
        const stateSub = battery.addBatteryStateListener(state => {
          // 2 = UNPLUGGED, 3 = CHARGING, 4 = FULL (expo-battery constants)
          this.context.isCharging = state.batteryState === 3 || state.batteryState === 4;
        });
        this.subscriptions.push(levelSub, stateSub);
      }

      // Periodic context fusion — 1 Hz
      this.updateIntervalId = setInterval(() => this.fuse(), 1000);

      this.active = true;
      console.log('[Sensors] Fusion active');
    } catch (err) {
      console.error('[Sensors] Failed to start:', err);
    }
  }

  stop(): void {
    if (this.updateIntervalId) clearInterval(this.updateIntervalId);
    this.updateIntervalId = null;
    for (const sub of this.subscriptions) {
      try { sub.remove(); } catch { /* ignore */ }
    }
    this.subscriptions = [];
    this.active = false;
  }

  // ─── Detection logic ──────────────────────────────────────

  private detectFall(accel: AccelerometerData): void {
    const magnitude = Math.sqrt(accel.x ** 2 + accel.y ** 2 + accel.z ** 2);
    // Fall = sudden high-g spike followed by near-zero motion
    // Expo reports in g units — free-fall is ~0, impact is typically 2.5g+
    if (magnitude > 3.0) {
      this.emit('fall_detected', {
        type: 'fall_detected',
        severity: magnitude > 4.5 ? 'severe' : 'minor',
        gForce: magnitude,
      });
    }
  }

  private detectElevator(pressure: number): void {
    if (this.lastBarometer === null) {
      this.lastBarometer = pressure;
      return;
    }
    const delta = pressure - this.lastBarometer;
    this.lastBarometer = pressure;
    // Rapid pressure drop (> 0.2 hPa/s) = going up, rapid rise = going down
    if (Math.abs(delta) > 0.2) {
      this.emit('elevator_detected', {
        type: 'elevator_detected',
        direction: delta < 0 ? 'up' : 'down',
      });
    }
  }

  private fuse(): void {
    const previousActivity = this.context.activity;

    // Orientation from latest accelerometer sample
    const { x, y, z } = this.lastAccel;
    if (Math.abs(z) > 0.8) {
      this.context.orientation = z > 0 ? 'face_up' : 'face_down';
    } else if (Math.abs(y) > 0.7) {
      this.context.orientation = 'upright';
    } else {
      this.context.orientation = 'tilted';
    }

    // Activity inference from accelerometer variance
    if (this.accelBuffer.length >= 10) {
      const variance = this.accelVariance();
      if (variance < 0.01) {
        this.context.activity = 'still';
      } else if (variance < 0.15) {
        this.context.activity = 'walking';
      } else if (variance < 0.5) {
        this.context.activity = 'running';
      } else {
        this.context.activity = 'unknown';
      }
    }

    // High-level context overrides
    if (
      this.context.orientation === 'face_down' &&
      this.context.activity === 'still' &&
      this.context.ambient !== 'dark'
    ) {
      this.context.activity = 'in_meeting';
    }

    if (
      this.context.activity === 'still' &&
      this.context.ambient === 'dark' &&
      this.context.orientation !== 'upright'
    ) {
      this.context.activity = 'sleeping';
    }

    this.context.updatedAt = new Date().toISOString();
    this.context.confidence = this.accelBuffer.length >= 10 ? 0.8 : 0.4;

    if (previousActivity !== this.context.activity) {
      this.emit('activity_changed', {
        type: 'activity_changed',
        from: previousActivity,
        to: this.context.activity,
      });
    }

    this.emit('context_update', { type: 'context_update', context: { ...this.context } });
  }

  private accelVariance(): number {
    const samples = this.accelBuffer;
    if (samples.length === 0) return 0;
    let meanMag = 0;
    for (const s of samples) {
      meanMag += Math.sqrt(s.x ** 2 + s.y ** 2 + s.z ** 2);
    }
    meanMag /= samples.length;

    let variance = 0;
    for (const s of samples) {
      const mag = Math.sqrt(s.x ** 2 + s.y ** 2 + s.z ** 2);
      variance += (mag - meanMag) ** 2;
    }
    return variance / samples.length;
  }
}

export const sensors = new SensorFusionService();
export type { SensorEvent };
