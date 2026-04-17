/**
 * Wake Word Service — "Always listening"
 *
 * Uses Picovoice Porcupine for on-device wake word detection.
 * Battery-optimized: ~2KB model, <1% CPU, nothing streams off-device.
 *
 * When triggered:
 *   1. Emit 'wake' event (keyword index included for multi-keyword builds)
 *   2. Caller plays chime and starts the voice loop (see voice.ts)
 *
 * Setup:
 *   1. Install (done): `@picovoice/porcupine-react-native`,
 *      `@picovoice/react-native-voice-processor`
 *   2. Get free EXPO_PUBLIC_PICOVOICE_KEY from console.picovoice.ai
 *   3. Train custom "Already" .ppn file in Picovoice Console
 *      (or use a built-in keyword like 'computer' for testing)
 *   4. Place .ppn in app/assets/wake-words/already_{platform}.ppn
 *   5. Call initWakeWord() after onboarding
 *
 * Graceful fallback: if the native module is unavailable (web, Expo Go,
 * missing access key, missing .ppn) we keep the service functional in
 * "simulate mode" so tap-the-orb still works during demos.
 */

import { EventEmitter } from 'events';
import { Platform } from 'react-native';

export interface WakeWordConfig {
  accessKey: string;
  keywordPaths?: string[];          // paths to .ppn files
  builtInKeywords?: string[];       // e.g. ['computer'] — works without a trained .ppn
  sensitivities?: number[];         // 0-1 per keyword, default 0.5
}

export type WakeWordEventPayload =
  | { type: 'wake'; keywordIndex: number; simulated: boolean }
  | { type: 'error'; error: Error }
  | { type: 'started' }
  | { type: 'stopped' };

// Dynamic types so a missing native module doesn't blow up TS
interface PorcupineManager {
  start(): Promise<void>;
  stop(): Promise<void>;
  delete(): Promise<void>;
}

interface PorcupineManagerStatic {
  fromKeywordPaths(
    accessKey: string,
    keywordPaths: string[],
    detectionCallback: (keywordIndex: number) => void,
    processErrorCallback?: (err: Error) => void,
    modelPath?: string,
    sensitivities?: number[]
  ): Promise<PorcupineManager>;
  fromBuiltInKeywords(
    accessKey: string,
    keywords: string[],
    detectionCallback: (keywordIndex: number) => void,
    processErrorCallback?: (err: Error) => void,
    modelPath?: string,
    sensitivities?: number[]
  ): Promise<PorcupineManager>;
}

function loadPorcupine(): { PorcupineManager: PorcupineManagerStatic } | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('@picovoice/porcupine-react-native');
    if (mod.PorcupineManager) return { PorcupineManager: mod.PorcupineManager };
    return null;
  } catch (err) {
    console.warn('[WakeWord] @picovoice/porcupine-react-native not available:', err);
    return null;
  }
}

class WakeWordService extends EventEmitter {
  private isListening = false;
  private manager: PorcupineManager | null = null;
  private mode: 'native' | 'simulate' = 'simulate';
  private lastConfig: WakeWordConfig | null = null;

  getMode(): 'native' | 'simulate' {
    return this.mode;
  }

  isActive(): boolean {
    return this.isListening;
  }

  /**
   * Start listening for the "Already" wake word.
   * Falls back to simulate mode if Porcupine isn't available.
   */
  async start(config: WakeWordConfig): Promise<void> {
    if (this.isListening) return;
    this.lastConfig = config;

    if (!config.accessKey) {
      console.warn('[WakeWord] No accessKey provided — running in simulate mode');
      this.mode = 'simulate';
      this.isListening = true;
      this.emit('started');
      return;
    }

    const porcupineLib = loadPorcupine();
    if (!porcupineLib) {
      console.warn('[WakeWord] Porcupine native module unavailable — simulate mode');
      this.mode = 'simulate';
      this.isListening = true;
      this.emit('started');
      return;
    }

    try {
      const onDetection = (keywordIndex: number) => {
        this.emit('wake', { type: 'wake', keywordIndex, simulated: false });
      };

      const onError = (err: Error) => {
        console.error('[WakeWord] Process error:', err);
        this.emit('error', { type: 'error', error: err });
      };

      if (config.keywordPaths && config.keywordPaths.length > 0) {
        this.manager = await porcupineLib.PorcupineManager.fromKeywordPaths(
          config.accessKey,
          config.keywordPaths,
          onDetection,
          onError,
          undefined,
          config.sensitivities
        );
      } else if (config.builtInKeywords && config.builtInKeywords.length > 0) {
        this.manager = await porcupineLib.PorcupineManager.fromBuiltInKeywords(
          config.accessKey,
          config.builtInKeywords,
          onDetection,
          onError,
          undefined,
          config.sensitivities
        );
      } else {
        throw new Error('Must provide either keywordPaths or builtInKeywords');
      }

      await this.manager.start();
      this.mode = 'native';
      this.isListening = true;
      this.emit('started');
      console.log('[WakeWord] Listening for wake word (native Porcupine)');
    } catch (err) {
      console.error('[WakeWord] Failed to start Porcupine, falling back to simulate:', err);
      this.mode = 'simulate';
      this.isListening = true;
      this.emit('started');
    }
  }

  async stop(): Promise<void> {
    if (!this.isListening) return;

    if (this.manager) {
      try {
        await this.manager.stop();
        await this.manager.delete();
      } catch (err) {
        console.warn('[WakeWord] stop error:', err);
      }
      this.manager = null;
    }

    this.isListening = false;
    this.emit('stopped');
    console.log('[WakeWord] Stopped');
  }

  /**
   * Manually trigger a wake event. Used by:
   *   - The orb tap in JarvisScreen (demo / accessibility fallback)
   *   - Simulate-mode environments (web, Expo Go)
   */
  simulateWake(keywordIndex: number = 0): void {
    if (!this.isListening && this.mode === 'simulate') {
      this.isListening = true; // allow simulate without explicit start
    }
    this.emit('wake', { type: 'wake', keywordIndex, simulated: true });
  }

  async restart(): Promise<void> {
    await this.stop();
    if (this.lastConfig) {
      await this.start(this.lastConfig);
    }
  }
}

export const wakeWord = new WakeWordService();

/**
 * Initialize the wake word service.
 * Call this once after onboarding completes.
 *
 * Resolves the correct .ppn asset path per platform if EXPO_PUBLIC_ALREADY_KEYWORD_PATH
 * is not explicitly provided.
 */
export async function initWakeWord(override?: Partial<WakeWordConfig>): Promise<void> {
  const accessKey = override?.accessKey ?? process.env.EXPO_PUBLIC_PICOVOICE_KEY ?? '';

  // Prefer custom-trained "Already" keyword if a path is configured.
  const keywordPath = override?.keywordPaths?.[0]
    ?? process.env.EXPO_PUBLIC_ALREADY_KEYWORD_PATH
    ?? '';

  const config: WakeWordConfig = keywordPath
    ? {
        accessKey,
        keywordPaths: [keywordPath],
        sensitivities: override?.sensitivities ?? [0.5],
      }
    : {
        accessKey,
        // Fallback to a built-in keyword for initial testing before "Already" is trained
        builtInKeywords: override?.builtInKeywords ?? ['computer'],
        sensitivities: override?.sensitivities ?? [0.5],
      };

  try {
    await wakeWord.start(config);
  } catch (err) {
    console.error('[WakeWord] initWakeWord failed:', err);
  }
}
