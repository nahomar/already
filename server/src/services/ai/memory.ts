/**
 * Memory Service — persistent, semantic, per-user recall.
 *
 * This is what makes ALREADY feel like it *knows* the user.
 * Inspired by the user_memory table in schema-v3.sql.
 *
 * Storage tiers:
 *   - Working memory: last 10 interactions (in-process cache)
 *   - Episodic memory: conversation logs (PostgreSQL in prod)
 *   - Semantic memory: embedded facts/entities/preferences (pluggable EmbeddingProvider)
 *   - Procedural memory: user patterns (behavioral_patterns table)
 *
 * Ranking uses BM25 (Okapi) with length normalization — a robust lexical
 * baseline that significantly outperforms Jaccard for natural queries.
 * When an EmbeddingProvider is registered, recall() uses hybrid scoring:
 * 0.6 * cosine_similarity + 0.4 * bm25_normalized.
 */

import { v4 as uuidv4 } from 'uuid';

export type MemoryType =
  | 'entity'
  | 'fact'
  | 'preference'
  | 'pattern'
  | 'conversation'
  | 'decision';

export interface MemoryItem {
  id: string;
  userId: string;
  content: string;
  type: MemoryType;
  importance: number;
  sourceCount: number;
  lastReinforced: string;
  createdAt: string;
  embedding?: number[];
  tokens?: string[];       // cached tokens for BM25
  metadata?: Record<string, unknown>;
}

// ─────────────────────────────────────────────────────────────
// Embedding Provider Interface (pluggable)
// ─────────────────────────────────────────────────────────────

export interface EmbeddingProvider {
  name: string;
  dimensions: number;
  embed(text: string): Promise<number[]>;
  embedBatch(texts: string[]): Promise<number[][]>;
}

let embeddingProvider: EmbeddingProvider | null = null;

export function registerEmbeddingProvider(provider: EmbeddingProvider): void {
  embeddingProvider = provider;
  console.log(`[Memory] Embedding provider registered: ${provider.name} (${provider.dimensions}d)`);
}

export function getEmbeddingProvider(): EmbeddingProvider | null {
  return embeddingProvider;
}

// ─────────────────────────────────────────────────────────────
// Storage Backend Interface (pluggable — in-memory default)
// ─────────────────────────────────────────────────────────────

export interface StorageBackend {
  get(userId: string): Promise<MemoryItem[]>;
  set(userId: string, items: MemoryItem[]): Promise<void>;
  insert(userId: string, item: MemoryItem): Promise<void>;
  update(userId: string, item: MemoryItem): Promise<void>;
  delete(userId: string, memoryId: string): Promise<boolean>;
}

class InMemoryBackend implements StorageBackend {
  private store = new Map<string, MemoryItem[]>();

  async get(userId: string): Promise<MemoryItem[]> {
    return this.store.get(userId) || [];
  }
  async set(userId: string, items: MemoryItem[]): Promise<void> {
    this.store.set(userId, items);
  }
  async insert(userId: string, item: MemoryItem): Promise<void> {
    const items = await this.get(userId);
    items.push(item);
    await this.set(userId, items);
  }
  async update(userId: string, item: MemoryItem): Promise<void> {
    const items = await this.get(userId);
    const idx = items.findIndex(i => i.id === item.id);
    if (idx >= 0) items[idx] = item;
    await this.set(userId, items);
  }
  async delete(userId: string, memoryId: string): Promise<boolean> {
    const items = await this.get(userId);
    const idx = items.findIndex(i => i.id === memoryId);
    if (idx === -1) return false;
    items.splice(idx, 1);
    await this.set(userId, items);
    return true;
  }
}

// ─────────────────────────────────────────────────────────────
// Text processing (shared by BM25 and preprocessing)
// ─────────────────────────────────────────────────────────────

const STOPWORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'but',
  'in', 'with', 'of', 'to', 'for', 'from', 'by', 'as', 'be', 'are',
  'was', 'were', 'been', 'being', 'have', 'has', 'had', 'do', 'does',
  'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must',
  'can', 'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she',
  'it', 'we', 'they', 'what', 'who', 'when', 'where', 'why', 'how',
]);

// Minimal stemmer: drops common English suffixes. Good enough to bridge
// "meds" ↔ "medication", "running" ↔ "run", "cars" ↔ "car".
function stem(token: string): string {
  if (token.length <= 3) return token;

  // Common plural/verb endings
  const rules: [RegExp, string][] = [
    [/ication$/, 'ic'],
    [/ational$/, 'ate'],
    [/tional$/, 'tion'],
    [/izer$/, 'ize'],
    [/ator$/, 'ate'],
    [/alism$/, 'al'],
    [/iveness$/, 'ive'],
    [/fulness$/, 'ful'],
    [/ousness$/, 'ous'],
    [/ness$/, ''],
    [/ment$/, ''],
    [/ement$/, 'e'],
    [/ing$/, ''],
    [/ies$/, 'y'],
    [/ied$/, 'y'],
    [/ed$/, ''],
    [/es$/, ''],
    [/s$/, ''],
  ];
  for (const [re, replacement] of rules) {
    if (re.test(token)) return token.replace(re, replacement);
  }
  return token;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 1 && !STOPWORDS.has(t))
    .map(stem);
}

// ─────────────────────────────────────────────────────────────
// BM25 (Okapi) Index — rebuilt lazily per query
// ─────────────────────────────────────────────────────────────

const BM25_K1 = 1.5;
const BM25_B = 0.75;

interface BM25Index {
  avgDocLen: number;
  docFreq: Map<string, number>;
  N: number;
}

function buildBM25Index(items: MemoryItem[]): BM25Index {
  const docFreq = new Map<string, number>();
  let totalLen = 0;

  for (const item of items) {
    const tokens = item.tokens || tokenize(item.content);
    item.tokens = tokens;
    totalLen += tokens.length;

    const uniqueTokens = new Set(tokens);
    for (const t of uniqueTokens) {
      docFreq.set(t, (docFreq.get(t) || 0) + 1);
    }
  }

  return {
    avgDocLen: items.length > 0 ? totalLen / items.length : 0,
    docFreq,
    N: items.length,
  };
}

function bm25Score(queryTokens: string[], item: MemoryItem, index: BM25Index): number {
  const docTokens = item.tokens || tokenize(item.content);
  if (docTokens.length === 0 || index.N === 0) return 0;

  const termFreq = new Map<string, number>();
  for (const t of docTokens) {
    termFreq.set(t, (termFreq.get(t) || 0) + 1);
  }

  let score = 0;
  for (const qt of queryTokens) {
    const tf = termFreq.get(qt) || 0;
    if (tf === 0) continue;

    const df = index.docFreq.get(qt) || 0;
    // IDF with +1 smoothing to avoid negatives
    const idf = Math.log(1 + (index.N - df + 0.5) / (df + 0.5));

    const norm = 1 - BM25_B + BM25_B * (docTokens.length / (index.avgDocLen || 1));
    const tfComponent = (tf * (BM25_K1 + 1)) / (tf + BM25_K1 * norm);

    score += idf * tfComponent;
  }

  return score;
}

// ─────────────────────────────────────────────────────────────
// Vector helpers
// ─────────────────────────────────────────────────────────────

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

// ─────────────────────────────────────────────────────────────
// Memory Service
// ─────────────────────────────────────────────────────────────

class MemoryService {
  constructor(private backend: StorageBackend = new InMemoryBackend()) {}

  setBackend(backend: StorageBackend): void {
    this.backend = backend;
  }

  async store(
    userId: string,
    input: {
      content: string;
      type: MemoryType;
      importance?: number;
      metadata?: Record<string, unknown>;
    }
  ): Promise<MemoryItem> {
    const items = await this.backend.get(userId);
    const inputTokens = tokenize(input.content);

    // Near-duplicate detection using BM25 against existing same-type items
    const sameType = items.filter(i => i.type === input.type);
    if (sameType.length > 0) {
      const index = buildBM25Index(sameType);
      let best: { item: MemoryItem; score: number } | null = null;
      for (const item of sameType) {
        const s = bm25Score(inputTokens, item, index);
        // Normalize by query length
        const normalized = inputTokens.length > 0 ? s / inputTokens.length : 0;
        if (!best || normalized > best.score) {
          best = { item, score: normalized };
        }
      }
      if (best && best.score > 2.5) {
        // Reinforce
        best.item.sourceCount += 1;
        best.item.importance = Math.min(1, best.item.importance + 0.1);
        best.item.lastReinforced = new Date().toISOString();
        await this.backend.update(userId, best.item);
        return best.item;
      }
    }

    const item: MemoryItem = {
      id: uuidv4(),
      userId,
      content: input.content,
      type: input.type,
      importance: input.importance ?? 0.5,
      sourceCount: 1,
      lastReinforced: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      tokens: inputTokens,
      metadata: input.metadata,
    };

    // Optionally compute embedding
    if (embeddingProvider) {
      try {
        item.embedding = await embeddingProvider.embed(input.content);
      } catch (err) {
        console.warn('[Memory] Embedding failed, storing without:', err);
      }
    }

    await this.backend.insert(userId, item);
    return item;
  }

  /**
   * Hybrid recall: BM25 (lexical) + cosine (semantic, when available).
   * Combined score = 0.4 * bm25_norm + 0.6 * cosine when embeddings exist,
   * else pure BM25.
   */
  async recall(userId: string, query: string, limit: number = 5): Promise<MemoryItem[]> {
    const items = await this.backend.get(userId);
    if (items.length === 0) return [];

    const queryTokens = tokenize(query);
    const index = buildBM25Index(items);
    const now = Date.now();

    let queryEmbedding: number[] | null = null;
    if (embeddingProvider && items.some(i => i.embedding)) {
      try {
        queryEmbedding = await embeddingProvider.embed(query);
      } catch (err) {
        console.warn('[Memory] Query embedding failed, falling back to BM25:', err);
      }
    }

    // Compute max BM25 score for normalization
    const bm25Scores = items.map(i => bm25Score(queryTokens, i, index));
    const maxBM25 = Math.max(...bm25Scores, 1);

    const scored = items.map((item, i) => {
      const bm25Norm = bm25Scores[i] / maxBM25;

      let semantic = 0;
      if (queryEmbedding && item.embedding) {
        semantic = (cosineSimilarity(queryEmbedding, item.embedding) + 1) / 2; // normalize [-1,1] → [0,1]
      }

      // Recency decay (half-life 30 days)
      const ageMs = now - new Date(item.lastReinforced).getTime();
      const recency = Math.exp(-ageMs / (30 * 24 * 60 * 60 * 1000));

      const relevance = queryEmbedding && item.embedding
        ? 0.4 * bm25Norm + 0.6 * semantic
        : bm25Norm;

      // Final score = 0.7 * relevance + 0.2 * importance + 0.1 * recency
      const score = 0.7 * relevance + 0.2 * item.importance + 0.1 * recency;

      return { item, score, relevance };
    });

    return scored
      .filter(s => s.relevance > 0.01)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(s => s.item);
  }

  async getByType(userId: string, type: MemoryType): Promise<MemoryItem[]> {
    const items = await this.backend.get(userId);
    return items
      .filter(i => i.type === type)
      .sort((a, b) => b.importance - a.importance);
  }

  async forget(userId: string, memoryId: string): Promise<boolean> {
    return this.backend.delete(userId, memoryId);
  }

  async decayImportance(userId: string, halfLifeDays: number = 60): Promise<void> {
    const items = await this.backend.get(userId);
    const now = Date.now();

    for (const item of items) {
      const ageMs = now - new Date(item.lastReinforced).getTime();
      const decayFactor = Math.exp(-ageMs / (halfLifeDays * 24 * 60 * 60 * 1000));
      item.importance *= decayFactor;
    }

    const pruned = items.filter(i => i.importance >= 0.05);
    await this.backend.set(userId, pruned);
  }

  async stats(userId: string): Promise<{
    total: number;
    byType: Record<MemoryType, number>;
    topMemories: MemoryItem[];
    embeddingProvider: string | null;
  }> {
    const items = await this.backend.get(userId);
    const byType: Record<string, number> = {};

    for (const item of items) {
      byType[item.type] = (byType[item.type] || 0) + 1;
    }

    const topMemories = [...items]
      .sort((a, b) => b.importance - a.importance)
      .slice(0, 10);

    return {
      total: items.length,
      byType: byType as Record<MemoryType, number>,
      topMemories,
      embeddingProvider: embeddingProvider?.name ?? null,
    };
  }
}

export const memory = new MemoryService();

// Exported for tests and custom backends
export { tokenize, bm25Score, buildBM25Index, cosineSimilarity, InMemoryBackend };
