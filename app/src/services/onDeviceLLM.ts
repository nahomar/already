/**
 * On-Device LLM Bridge.
 *
 * JARVIS answered Tony in milliseconds because he had a hand-built supercomputer
 * in the basement. Our phone equivalent: the new on-device frontier models.
 *
 *   - iOS 26+: Apple Foundation Models (~3B params, 200-400ms first-token)
 *     Access via SystemLanguageModel in Swift
 *   - Android 15+ with AICore: Gemini Nano (~3.25B params, similar latency)
 *     Access via com.google.ai.edge.aicore
 *   - Fallback: Llama 3.2 1B via llama.rn (MIT licensed, runs on any device)
 *
 * Claude API round-trip is 500-2000ms. On-device is 80-300ms. That's the gap
 * between "feels like a bot" and "feels like JARVIS."
 *
 * Routing decisions made by latencyRouter.ts:
 *   - Simple command? → fast path regex (0ms, skip LLM)
 *   - Short query, generic context? → on-device (80-300ms)
 *   - Complex reasoning, large context? → Claude API (500-2000ms)
 *   - Emergency? → pre-cached canned response (0ms)
 */

import { Platform } from 'react-native';

export interface OnDeviceLLMResult {
  text: string;
  model: string;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
}

export interface OnDeviceLLMModule {
  /** Name of the underlying model (platform-specific). */
  modelName(): string;

  /** Is the model loaded and ready to generate? */
  isReady(): Promise<boolean>;

  /** Generate a response. Streaming optional in v2. */
  generate(prompt: string, options?: { maxTokens?: number; temperature?: number }): Promise<OnDeviceLLMResult>;

  /** Download/warm the model if necessary. Call on app boot. */
  warm(): Promise<void>;
}

function loadNative(): OnDeviceLLMModule | null {
  if (Platform.OS === 'web') return null;
  try {
    // Expected shape: native module exposed via the react-native bridge.
    // Priority order: AppleFoundationModels → GeminiNano → LlamaRN.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../native/onDeviceLLM');
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

class OnDeviceLLMService {
  private native: OnDeviceLLMModule | null;
  private ready = false;
  private warmPromise: Promise<void> | null = null;

  constructor() {
    this.native = loadNative();
  }

  isAvailable(): boolean {
    return this.native !== null;
  }

  modelName(): string {
    return this.native?.modelName() ?? 'none';
  }

  async warm(): Promise<void> {
    if (!this.native) return;
    if (!this.warmPromise) {
      this.warmPromise = this.native.warm().then(() => {
        this.ready = true;
      }).catch(err => {
        console.warn('[OnDeviceLLM] Warm failed:', err);
        this.warmPromise = null; // allow retry
      });
    }
    return this.warmPromise;
  }

  async generate(
    prompt: string,
    options?: { maxTokens?: number; temperature?: number }
  ): Promise<OnDeviceLLMResult | null> {
    if (!this.native) return null;
    if (!this.ready) {
      const readyCheck = await this.native.isReady();
      if (!readyCheck) {
        await this.warm();
      }
    }

    const started = Date.now();
    try {
      const result = await this.native.generate(prompt, options);
      return {
        ...result,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      console.warn('[OnDeviceLLM] Generate failed:', err);
      return null;
    }
  }
}

export const onDeviceLLM = new OnDeviceLLMService();
