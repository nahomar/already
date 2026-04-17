/**
 * Face + Voice Recognition — "JARVIS knows everyone on sight."
 *
 * Goal: when the user says "Call mom" or takes a photo with Pepper in it,
 * ALREADY knows who that is and pulls the right context.
 *
 * Strategy (privacy-first, on-device-only):
 *
 *   FACES:
 *     - iOS: Vision framework (VNDetectFaceRectanglesRequest + face-landmark)
 *     - Android: ML Kit Face Detection (Google Play Services)
 *     - Embed each detected face with a small on-device model (MobileFaceNet)
 *     - Store 128-d embeddings locally (never uploaded)
 *     - Cosine-match against enrolled persons in the person graph
 *
 *   VOICES:
 *     - iOS: SFSpeechRecognizer + voice-activity detection
 *     - Speaker embeddings via ECAPA-TDNN (on-device) or Pyannote (server-side for enrollment)
 *     - Match speaker embeddings to enrolled voiceprints per person
 *
 * For MVP we expose a clean interface that native modules can fill in.
 * Nothing leaves the device. Enrollment is explicit: the user taps a face
 * and confirms "that's Mariam."
 */

import { Platform } from 'react-native';

export interface FaceEmbedding {
  vector: number[];           // 128-d or 512-d depending on model
  boundingBox: { x: number; y: number; width: number; height: number };
  confidence: number;
}

export interface VoiceEmbedding {
  vector: number[];           // 192-d ECAPA-TDNN
  sampleDurationMs: number;
  confidence: number;
}

export interface RecognitionMatch {
  personId: string | null;
  personName: string | null;
  similarity: number;         // 0-1 cosine similarity
  isMatch: boolean;           // true if similarity > threshold
}

const FACE_MATCH_THRESHOLD = 0.78;
const VOICE_MATCH_THRESHOLD = 0.72;

// Per-user enrolled templates (in-process cache — mirrors persistent store)
const faceTemplates = new Map<string, Array<{ personId: string; vector: number[] }>>();
const voiceTemplates = new Map<string, Array<{ personId: string; vector: number[] }>>();

function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] ** 2;
    nb += b[i] ** 2;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

// ─── Native module bridge (stub — wire to ML Kit / Vision) ──

interface NativeRecognitionModule {
  detectFaces(imageUri: string): Promise<FaceEmbedding[]>;
  extractVoiceEmbedding(audioUri: string): Promise<VoiceEmbedding>;
  isAvailable(): boolean;
}

function loadNative(): NativeRecognitionModule | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../native/recognition');
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

// ─── Service ────────────────────────────────────────────────

class RecognitionService {
  private native: NativeRecognitionModule | null = null;

  constructor() {
    this.native = loadNative();
  }

  isNativeAvailable(): boolean {
    return this.native?.isAvailable() ?? false;
  }

  // ── Face ──

  async detectFaces(imageUri: string): Promise<FaceEmbedding[]> {
    if (!this.native) {
      console.warn('[Recognition] Native module unavailable — returning empty faces');
      return [];
    }
    return this.native.detectFaces(imageUri);
  }

  async enrollFace(userId: string, personId: string, embedding: FaceEmbedding): Promise<void> {
    const templates = faceTemplates.get(userId) ?? [];
    templates.push({ personId, vector: embedding.vector });
    faceTemplates.set(userId, templates);
    // TODO: persist to SecureStore or filesystem
  }

  async matchFace(userId: string, embedding: FaceEmbedding): Promise<RecognitionMatch> {
    const templates = faceTemplates.get(userId) ?? [];
    if (templates.length === 0) {
      return { personId: null, personName: null, similarity: 0, isMatch: false };
    }

    let best: { personId: string; similarity: number } = { personId: '', similarity: -1 };
    for (const t of templates) {
      const s = cosine(embedding.vector, t.vector);
      if (s > best.similarity) best = { personId: t.personId, similarity: s };
    }

    return {
      personId: best.similarity >= FACE_MATCH_THRESHOLD ? best.personId : null,
      personName: null, // filled by caller via person graph lookup
      similarity: best.similarity,
      isMatch: best.similarity >= FACE_MATCH_THRESHOLD,
    };
  }

  // ── Voice ──

  async extractVoiceEmbedding(audioUri: string): Promise<VoiceEmbedding | null> {
    if (!this.native) return null;
    return this.native.extractVoiceEmbedding(audioUri);
  }

  async enrollVoice(userId: string, personId: string, embedding: VoiceEmbedding): Promise<void> {
    const templates = voiceTemplates.get(userId) ?? [];
    templates.push({ personId, vector: embedding.vector });
    voiceTemplates.set(userId, templates);
  }

  async matchVoice(userId: string, embedding: VoiceEmbedding): Promise<RecognitionMatch> {
    const templates = voiceTemplates.get(userId) ?? [];
    if (templates.length === 0) {
      return { personId: null, personName: null, similarity: 0, isMatch: false };
    }

    let best: { personId: string; similarity: number } = { personId: '', similarity: -1 };
    for (const t of templates) {
      const s = cosine(embedding.vector, t.vector);
      if (s > best.similarity) best = { personId: t.personId, similarity: s };
    }

    return {
      personId: best.similarity >= VOICE_MATCH_THRESHOLD ? best.personId : null,
      personName: null,
      similarity: best.similarity,
      isMatch: best.similarity >= VOICE_MATCH_THRESHOLD,
    };
  }

  getStats(): { faceTemplateCount: number; voiceTemplateCount: number; nativeAvailable: boolean } {
    let faceCount = 0;
    let voiceCount = 0;
    for (const t of faceTemplates.values()) faceCount += t.length;
    for (const t of voiceTemplates.values()) voiceCount += t.length;
    return {
      faceTemplateCount: faceCount,
      voiceTemplateCount: voiceCount,
      nativeAvailable: this.isNativeAvailable(),
    };
  }
}

export const recognition = new RecognitionService();
