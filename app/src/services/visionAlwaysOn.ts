/**
 * Vision Always-On — "HUD mode."
 *
 * JARVIS saw what Tony saw — continuous visual stream fed through his
 * reasoning. We can't pipe raw video to Claude Vision (too expensive and
 * latency-heavy), so we:
 *
 *   1. Sample frames at 1 Hz during HUD mode
 *   2. Run on-device delta detection (is anything meaningfully different
 *      from the last frame?)
 *   3. Only send to Claude Vision when:
 *      a) Significant change detected (new scene)
 *      b) User explicitly asked ("Already, what am I looking at?")
 *      c) Known trigger (receipt-like layout, document)
 *
 * This keeps cost down and preserves battery while still giving the
 * "JARVIS sees" experience for key moments.
 */

import { Platform } from 'react-native';
import { EventEmitter } from 'events';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3001';

interface ExpoCameraModule {
  CameraView: any;
  useCameraPermissions?: () => [unknown, () => Promise<unknown>];
  requestCameraPermissionsAsync?: () => Promise<{ status: string }>;
  Camera?: any;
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

type VisionTask = 'open' | 'receipt' | 'document' | 'identify' | 'translate';

export interface VisionFrameResult {
  task: VisionTask;
  text: string;
  structured?: unknown;
  timestamp: string;
}

class VisionAlwaysOnService extends EventEmitter {
  private active = false;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private lastFrameHash: string | null = null;
  private captureFn: (() => Promise<string | null>) | null = null;

  /**
   * Register a capture function. The JarvisScreen should call this with
   * a closure that returns a base64 data URL of the current camera frame.
   * Decoupling this keeps the camera UI in React-land while the processing
   * logic stays here.
   */
  registerCapture(fn: () => Promise<string | null>): void {
    this.captureFn = fn;
  }

  isActive(): boolean {
    return this.active;
  }

  async start(intervalMs: number = 1000): Promise<void> {
    if (this.active) return;
    if (!this.captureFn) {
      console.warn('[VisionAlwaysOn] No capture fn registered');
      return;
    }

    this.active = true;
    this.intervalId = setInterval(() => this.tick(), intervalMs);
    console.log('[VisionAlwaysOn] Started HUD mode');
  }

  stop(): void {
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = null;
    this.active = false;
    this.lastFrameHash = null;
  }

  /**
   * Force analysis of the current frame regardless of delta.
   * Use for "Already, what am I looking at?" voice command.
   */
  async analyzeNow(task: VisionTask = 'open', context?: string): Promise<VisionFrameResult | null> {
    if (!this.captureFn) return null;
    const frame = await this.captureFn();
    if (!frame) return null;
    return this.sendFrame(frame, task, context);
  }

  private async tick(): Promise<void> {
    if (!this.captureFn) return;

    const frame = await this.captureFn();
    if (!frame) return;

    const hash = this.cheapHash(frame);
    if (hash === this.lastFrameHash) return; // no meaningful change
    this.lastFrameHash = hash;

    // Auto-classify on significant change
    const task = this.classify(frame);
    if (task === 'open') return; // skip uninteresting frames to save API cost

    await this.sendFrame(frame, task);
  }

  private async sendFrame(
    dataUrl: string,
    task: VisionTask,
    context?: string
  ): Promise<VisionFrameResult | null> {
    try {
      const res = await fetch(`${API_BASE}/api/vision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: dataUrl, task, context }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { text: string; structured?: unknown };

      const result: VisionFrameResult = {
        task,
        text: data.text,
        structured: data.structured,
        timestamp: new Date().toISOString(),
      };
      this.emit('frame_analyzed', result);
      return result;
    } catch (err) {
      console.error('[VisionAlwaysOn] Send failed:', err);
      return null;
    }
  }

  private classify(_dataUrl: string): VisionTask {
    // In production: fast on-device classifier (Core ML / ML Kit) to route.
    // For now: return 'open' so we only analyze when user explicitly asks.
    return 'open';
  }

  private cheapHash(s: string): string {
    // Sample every Nth byte of the base64 — enough to detect big changes.
    let h = 0;
    const step = Math.max(1, Math.floor(s.length / 256));
    for (let i = 0; i < s.length; i += step) {
      h = (h * 31 + s.charCodeAt(i)) | 0;
    }
    return String(h);
  }
}

export const visionAlwaysOn = new VisionAlwaysOnService();

// Expose camera permission helper
export async function ensureCameraPermission(): Promise<boolean> {
  const cam = tryRequire<ExpoCameraModule>('expo-camera');
  if (!cam) return false;
  try {
    if (cam.requestCameraPermissionsAsync) {
      const { status } = await cam.requestCameraPermissionsAsync();
      return status === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}
