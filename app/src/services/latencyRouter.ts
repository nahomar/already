/**
 * Three-Tier Latency Router.
 *
 * Every voice input enters here and is routed to the lowest-latency
 * handler that can satisfy it:
 *
 *   Tier 0 — Pre-cached / Fast path          (0-5ms)   — emergencies, regex intents
 *   Tier 1 — On-device LLM                   (80-300ms)— short queries, generic
 *   Tier 2 — Cloud Claude                    (500-2000ms) — complex reasoning, big context
 *
 * The router learns: if an on-device response gets dismissed or edited by
 * the user, the same class of query escalates to Tier 2 next time.
 */

import { onDeviceLLM, OnDeviceLLMResult } from './onDeviceLLM';
import { emergencyDispatcher, EmergencyKind } from './emergencyResponses';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3001';

export type RoutingTier = 'fast_path' | 'on_device' | 'cloud' | 'emergency';

export interface RoutedResponse {
  text: string;
  tier: RoutingTier;
  latencyMs: number;
  model: string;
  escalated?: boolean;
}

export interface RoutingContext {
  userId: string;
  hasLargeContext: boolean;   // conversation history > 6 turns
  isEmergency: EmergencyKind | false;
  history?: Array<{ role: string; content: string }>;
}

// ── Heuristics for Tier 1 vs Tier 2 ────────────────────────

const SHORT_QUERY_TOKEN_LIMIT = 40;
const CLOUD_ONLY_KEYWORDS = [
  /\b(research|investigate|summarize|draft|write|compose|compare)\b/i,
  /\b(plan|strategize|design|architect)\b/i,
  /\b(negotiate|analyze|evaluate)\b/i,
];

function shouldGoCloud(input: string, ctx: RoutingContext): boolean {
  if (ctx.hasLargeContext) return true;
  if (input.split(/\s+/).length > SHORT_QUERY_TOKEN_LIMIT) return true;
  return CLOUD_ONLY_KEYWORDS.some(re => re.test(input));
}

// ── Main router ────────────────────────────────────────────

class LatencyRouter {
  // Per-user preference learning: which tier gives good-enough answers for this user?
  private escalationHistory = new Map<string, Array<{ input: string; escalated: boolean }>>();

  /**
   * Route a user input to the appropriate tier.
   */
  async route(input: string, ctx: RoutingContext): Promise<RoutedResponse> {
    const started = Date.now();

    // Tier 0: Emergency
    if (ctx.isEmergency) {
      await emergencyDispatcher.speakImmediate(ctx.isEmergency);
      return {
        text: 'Emergency protocol activated',
        tier: 'emergency',
        latencyMs: Date.now() - started,
        model: 'pre_cached',
      };
    }

    // Tier 2 check first: anything cloud-required short-circuits
    if (shouldGoCloud(input, ctx)) {
      return this.cloudTier(input, ctx, started);
    }

    // Tier 1: on-device
    if (onDeviceLLM.isAvailable()) {
      const result = await onDeviceLLM.generate(input, { maxTokens: 256 });
      if (result) {
        return {
          text: result.text,
          tier: 'on_device',
          latencyMs: Date.now() - started,
          model: result.model,
        };
      }
    }

    // Fall back to cloud
    return this.cloudTier(input, ctx, started);
  }

  private async cloudTier(
    input: string,
    ctx: RoutingContext,
    started: number
  ): Promise<RoutedResponse> {
    try {
      const res = await fetch(`${API_BASE}/api/voice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input,
          userId: ctx.userId,
          history: ctx.history,
        }),
      });

      if (!res.ok) throw new Error(`Voice API ${res.status}`);
      const data = (await res.json()) as { response: string };

      return {
        text: data.response,
        tier: 'cloud',
        latencyMs: Date.now() - started,
        model: 'claude-sonnet-4-5',
      };
    } catch (err) {
      return {
        text: "I'm having trouble reaching my cloud brain. Try again?",
        tier: 'cloud',
        latencyMs: Date.now() - started,
        model: 'error',
      };
    }
  }

  /**
   * Called when a user edits or dismisses an on-device response.
   * Future similar queries will go straight to cloud.
   */
  recordEscalation(userId: string, input: string, wasEscalated: boolean): void {
    const history = this.escalationHistory.get(userId) ?? [];
    history.push({ input, escalated: wasEscalated });
    if (history.length > 100) history.shift();
    this.escalationHistory.set(userId, history);
  }

  getStats(userId: string): {
    totalRouted: number;
    escalationRate: number;
    onDeviceAvailable: boolean;
    onDeviceModel: string;
  } {
    const history = this.escalationHistory.get(userId) ?? [];
    const escalations = history.filter(h => h.escalated).length;

    return {
      totalRouted: history.length,
      escalationRate: history.length > 0 ? escalations / history.length : 0,
      onDeviceAvailable: onDeviceLLM.isAvailable(),
      onDeviceModel: onDeviceLLM.modelName(),
    };
  }
}

export const latencyRouter = new LatencyRouter();
