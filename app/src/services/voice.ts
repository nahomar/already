/**
 * Voice Loop Service — STT → Claude → TTS
 *
 * On wake word detection:
 *   1. Play chime (caller's responsibility)
 *   2. Start microphone recording via @react-native-voice/voice (on-device STT)
 *   3. Parse speech results → handleTranscript()
 *   4. POST transcript to /api/voice
 *   5. Speak response via expo-speech
 *   6. Return to idle
 *
 * Supports a simulation mode for web / Expo Go where the native voice
 * module isn't available — caller can push a transcript directly via
 * handleTranscript() and everything else still works.
 *
 * Latency targets:
 *   - Wake word detection: <50ms (Porcupine, on-device)
 *   - STT: <500ms (on-device via @react-native-voice/voice)
 *   - Claude first token: <1500ms (streaming)
 *   - TTS first audio: <300ms (expo-speech)
 */

import { EventEmitter } from 'events';
import { Platform } from 'react-native';
import * as Speech from 'expo-speech';
import type { ConversationTurn } from './types';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3001';

export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

// Lazy dynamic import — @react-native-voice/voice isn't available on web / Expo Go.
// We wrap it so TypeScript type-checks without the package being available at build time.
type SpeechResultsEvent = { value?: string[] };
type SpeechErrorEvent = { error?: { message?: string; code?: string } };

interface VoiceModule {
  onSpeechStart?: ((e: unknown) => void) | null;
  onSpeechEnd?: ((e: unknown) => void) | null;
  onSpeechResults?: ((e: SpeechResultsEvent) => void) | null;
  onSpeechPartialResults?: ((e: SpeechResultsEvent) => void) | null;
  onSpeechError?: ((e: SpeechErrorEvent) => void) | null;
  start(locale: string): Promise<void>;
  stop(): Promise<void>;
  cancel(): Promise<void>;
  destroy(): Promise<void>;
  isAvailable(): Promise<number | boolean>;
}

function loadVoiceModule(): VoiceModule | null {
  // Web doesn't have react-native-voice
  if (Platform.OS === 'web') return null;
  try {
    // Use require so a missing module doesn't crash at import time
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('@react-native-voice/voice');
    return (mod.default ?? mod) as VoiceModule;
  } catch (err) {
    console.warn('[Voice] @react-native-voice/voice not available:', err);
    return null;
  }
}

class VoiceService extends EventEmitter {
  private state: VoiceState = 'idle';
  private history: ConversationTurn[] = [];
  private nativeVoice: VoiceModule | null = null;
  private installed = false;
  private lastPartial: string = '';
  private listenTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private readonly maxListenMs = 10_000; // auto-stop if user says nothing for 10s

  constructor() {
    super();
    this.nativeVoice = loadVoiceModule();
    if (this.nativeVoice) this.installHandlers();
  }

  private installHandlers(): void {
    if (!this.nativeVoice || this.installed) return;
    const v = this.nativeVoice;

    v.onSpeechStart = () => {
      console.log('[Voice] Native STT started');
    };

    v.onSpeechPartialResults = (e: SpeechResultsEvent) => {
      if (e.value && e.value.length > 0) {
        this.lastPartial = e.value[0];
      }
    };

    v.onSpeechResults = (e: SpeechResultsEvent) => {
      const text = e.value?.[0] ?? this.lastPartial;
      if (text && text.trim()) {
        void this.handleTranscript(text.trim());
      }
    };

    v.onSpeechEnd = () => {
      console.log('[Voice] Native STT ended');
      this.clearListenTimeout();
      // If results fired, handleTranscript ran already.
      // If no results, fall back to whatever partial we captured.
      if (this.state === 'listening' && this.lastPartial.trim()) {
        void this.handleTranscript(this.lastPartial.trim());
      }
    };

    v.onSpeechError = (e: SpeechErrorEvent) => {
      const msg = e.error?.message ?? 'Unknown STT error';
      console.warn('[Voice] STT error:', msg);
      this.clearListenTimeout();
      this.setState('idle');
      this.emit('error', new Error(msg));
    };

    this.installed = true;
  }

  getState(): VoiceState {
    return this.state;
  }

  isNativeSTTAvailable(): boolean {
    return this.nativeVoice !== null;
  }

  private setState(state: VoiceState): void {
    this.state = state;
    this.emit('stateChange', state);
  }

  getHistory(): ConversationTurn[] {
    return [...this.history];
  }

  /**
   * Begin a voice interaction after wake word trigger.
   */
  async startListening(locale: string = 'en-US'): Promise<void> {
    if (this.state === 'listening') return;

    this.setState('listening');
    this.lastPartial = '';

    if (!this.nativeVoice) {
      // No native STT — caller must provide transcript via handleTranscript()
      console.log('[Voice] No native STT; awaiting manual transcript');
      return;
    }

    try {
      const available = await this.nativeVoice.isAvailable();
      if (!available) {
        this.setState('error');
        this.emit('error', new Error('Voice recognition not available on this device'));
        return;
      }

      await this.nativeVoice.start(locale);

      // Safety net: stop after maxListenMs if the user never speaks.
      this.listenTimeoutId = setTimeout(() => {
        void this.stopListening();
      }, this.maxListenMs);
    } catch (err) {
      this.setState('error');
      this.emit('error', err instanceof Error ? err : new Error(String(err)));
    }
  }

  async stopListening(): Promise<void> {
    this.clearListenTimeout();
    if (this.nativeVoice && this.state === 'listening') {
      try {
        await this.nativeVoice.stop();
      } catch (err) {
        console.warn('[Voice] stop error:', err);
      }
    }
    if (this.state === 'listening') this.setState('idle');
  }

  async cancelListening(): Promise<void> {
    this.clearListenTimeout();
    if (this.nativeVoice && this.state === 'listening') {
      try {
        await this.nativeVoice.cancel();
      } catch (err) {
        console.warn('[Voice] cancel error:', err);
      }
    }
    this.setState('idle');
  }

  private clearListenTimeout(): void {
    if (this.listenTimeoutId) {
      clearTimeout(this.listenTimeoutId);
      this.listenTimeoutId = null;
    }
  }

  /**
   * Accepts a transcript — either from native STT callback or manual
   * (text fallback on web / Expo Go / typed input for accessibility).
   */
  async handleTranscript(text: string): Promise<void> {
    if (!text.trim()) return;
    this.clearListenTimeout();

    this.history.push({
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    });
    this.emit('transcript', text);

    await this.processWithClaude(text);
  }

  private async processWithClaude(userInput: string): Promise<void> {
    this.setState('thinking');

    try {
      const response = await fetch(`${API_BASE}/api/voice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: userInput,
          history: this.history.slice(-6),
        }),
      });

      if (!response.ok) {
        throw new Error(`Voice API returned ${response.status}`);
      }

      const data = (await response.json()) as { response?: string };
      const responseText = data.response ?? '';

      this.history.push({
        role: 'assistant',
        content: responseText,
        timestamp: new Date().toISOString(),
      });

      this.emit('response', responseText);
      await this.speak(responseText);
    } catch (err) {
      this.setState('error');
      this.emit('error', err instanceof Error ? err : new Error(String(err)));
      console.error('[Voice] Error:', err);
    }
  }

  /**
   * Speak text using expo-speech.
   * Uses a British voice on iOS when available for that calm Jarvis tone.
   */
  async speak(text: string, options?: Speech.SpeechOptions): Promise<void> {
    if (!text.trim()) {
      this.setState('idle');
      return;
    }

    this.setState('speaking');

    // Prefer a calm voice — platform-specific defaults
    const voice = options?.voice
      ?? (Platform.OS === 'ios' ? 'com.apple.voice.compact.en-GB.Daniel' : undefined);

    return new Promise<void>((resolve) => {
      Speech.speak(text, {
        language: options?.language ?? 'en-US',
        pitch: options?.pitch ?? 1.0,
        rate: options?.rate ?? 1.0,
        voice,
        onDone: () => {
          this.setState('idle');
          resolve();
        },
        onStopped: () => {
          this.setState('idle');
          resolve();
        },
        onError: () => {
          this.setState('idle');
          resolve();
        },
      });
    });
  }

  stopSpeaking(): void {
    Speech.stop();
    if (this.state === 'speaking') this.setState('idle');
  }

  clearHistory(): void {
    this.history = [];
  }

  async destroy(): Promise<void> {
    this.clearListenTimeout();
    if (this.nativeVoice) {
      try {
        await this.nativeVoice.destroy();
      } catch {
        // ignore
      }
    }
    this.removeAllListeners();
  }
}

export const voice = new VoiceService();
