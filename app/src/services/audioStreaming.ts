/**
 * Streaming Voice with Interruption — real Jarvis conversation feel.
 *
 * When ALREADY speaks a long answer ("Your 7 AM board meeting has three
 * action items: first, review the Q3 deck..."), the user should be able
 * to just say "skip to the third one" and have ALREADY cut off mid-sentence
 * and obey, like Tony does with JARVIS.
 *
 * How this works:
 *   1. Client POSTs to /api/voice/stream (elevenlabs.ts endpoint)
 *   2. Server streams SSE: `text` chunks + `audio` chunks (mp3 base64)
 *   3. Client plays audio sequentially via expo-av Sound objects
 *   4. While playing, VAD runs on the mic; if user's voice detected,
 *      we abort the SSE connection, stop all queued audio, and start STT
 *   5. New STT result → new POST → new stream, and we're back
 *
 * Falls back to the non-streaming /api/voice endpoint if ElevenLabs key
 * isn't set (voice.ts handles that path).
 */

import { Platform } from 'react-native';
import { EventEmitter } from 'events';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3001';

interface ExpoAvModule {
  Audio: {
    Sound: {
      createAsync(
        source: { uri: string },
        initialStatus?: { shouldPlay?: boolean }
      ): Promise<{ sound: ExpoSound; status: unknown }>;
    };
    setAudioModeAsync(mode: unknown): Promise<void>;
  };
}

interface ExpoSound {
  playAsync(): Promise<unknown>;
  stopAsync(): Promise<unknown>;
  unloadAsync(): Promise<unknown>;
  setOnPlaybackStatusUpdate(cb: (status: any) => void): void;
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

export type StreamingVoiceEvent =
  | { type: 'text'; chunk: string }
  | { type: 'audio_chunk'; mime: string }
  | { type: 'done'; fullText: string }
  | { type: 'interrupted' }
  | { type: 'error'; message: string };

class AudioStreamingService extends EventEmitter {
  private abortController: AbortController | null = null;
  private queuedSounds: ExpoSound[] = [];
  private expoAv: ExpoAvModule | null = null;
  private speaking = false;
  private vadListener: ((voiceDetected: boolean) => void) | null = null;

  constructor() {
    super();
    this.expoAv = tryRequire<ExpoAvModule>('expo-av');
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  /**
   * Register a VAD callback. The wake-word / voice module should call
   * this whenever speech is detected; if we're speaking at the time,
   * we interrupt ourselves.
   */
  onVoiceActivity(listener: (voiceDetected: boolean) => void): void {
    this.vadListener = listener;
  }

  /**
   * External VAD signal. Call this when the user starts talking.
   */
  notifyVoiceActivity(voiceDetected: boolean): void {
    if (voiceDetected && this.speaking) {
      console.log('[AudioStream] User started talking — interrupting');
      this.interrupt();
    }
    this.vadListener?.(voiceDetected);
  }

  /**
   * Stream a voice response from the server.
   */
  async stream(input: string, history?: unknown[]): Promise<void> {
    this.interrupt(); // cancel any in-flight stream first

    this.abortController = new AbortController();
    this.speaking = true;

    try {
      const res = await fetch(`${API_BASE}/api/voice/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input, history }),
        signal: this.abortController.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`Stream failed: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // SSE parse — events separated by \n\n
        let sep = buffer.indexOf('\n\n');
        while (sep !== -1) {
          const chunk = buffer.substring(0, sep);
          buffer = buffer.substring(sep + 2);
          await this.handleSseChunk(chunk);
          sep = buffer.indexOf('\n\n');
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        this.emit('interrupted', { type: 'interrupted' });
      } else {
        this.emit('error', { type: 'error', message: err?.message || 'Stream error' });
      }
    } finally {
      this.speaking = false;
      this.abortController = null;
    }
  }

  interrupt(): void {
    if (this.abortController) {
      try { this.abortController.abort(); } catch { /* ignore */ }
      this.abortController = null;
    }
    // Stop all queued sounds
    for (const s of this.queuedSounds) {
      try {
        void s.stopAsync();
        void s.unloadAsync();
      } catch { /* ignore */ }
    }
    this.queuedSounds = [];
    this.speaking = false;
  }

  private async handleSseChunk(chunk: string): Promise<void> {
    const lines = chunk.split('\n');
    let event = 'message';
    let dataStr = '';

    for (const line of lines) {
      if (line.startsWith('event: ')) event = line.substring(7);
      else if (line.startsWith('data: ')) dataStr = line.substring(6);
    }

    if (!dataStr) return;

    try {
      const data = JSON.parse(dataStr);

      if (event === 'text') {
        this.emit('text', { type: 'text', chunk: data.chunk });
      } else if (event === 'audio') {
        await this.playAudioChunk(data.base64, data.mime);
        this.emit('audio_chunk', { type: 'audio_chunk', mime: data.mime });
      } else if (event === 'done') {
        this.emit('done', { type: 'done', fullText: data.fullText });
      } else if (event === 'error') {
        this.emit('error', { type: 'error', message: data.message });
      }
    } catch (err) {
      console.warn('[AudioStream] Parse error:', err);
    }
  }

  private async playAudioChunk(base64: string, mime: string): Promise<void> {
    if (!this.expoAv) return;

    // Turn base64 into a data URI that expo-av can load
    const uri = `data:${mime};base64,${base64}`;

    try {
      const { sound } = await this.expoAv.Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true }
      );

      this.queuedSounds.push(sound);

      sound.setOnPlaybackStatusUpdate(status => {
        if (status?.didJustFinish) {
          const idx = this.queuedSounds.indexOf(sound);
          if (idx >= 0) this.queuedSounds.splice(idx, 1);
          void sound.unloadAsync();
        }
      });
    } catch (err) {
      console.warn('[AudioStream] Play chunk error:', err);
    }
  }
}

export const audioStreaming = new AudioStreamingService();
