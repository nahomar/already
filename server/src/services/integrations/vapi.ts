/**
 * VAPI Integration — Autonomous Phone Calls.
 *
 * This is THE viral moment: "Already called Comcast and saved me $300."
 *
 * VAPI (https://vapi.ai) provides an API for placing outbound calls with
 * a voice agent that can:
 *   - Navigate IVR menus
 *   - Converse naturally with human reps
 *   - Extract structured outcomes (price negotiated, date booked)
 *   - Transcribe the entire call for user review
 *
 * Use cases:
 *   - Negotiate bills (Comcast, insurance, gym memberships)
 *   - Book appointments (dentist, DMV, salons)
 *   - Cancel subscriptions that don't have self-serve cancellation
 *   - Request refunds / dispute charges
 *
 * All calls start in YELLOW zone — user must approve the mission briefing
 * before the call is placed. Red zone = financial transactions NEVER autonomous.
 *
 * Alternative provider: Retell AI (https://retellai.com).
 * The interface abstracts both.
 */

import { v4 as uuidv4 } from 'uuid';

export type CallStatus =
  | 'draft'           // mission briefing created, awaiting user approval
  | 'approved'        // user approved, call queued
  | 'in_progress'     // call is live
  | 'completed'       // call ended, outcome captured
  | 'failed'
  | 'cancelled';

export type CallObjective =
  | 'negotiate_bill'
  | 'cancel_subscription'
  | 'book_appointment'
  | 'dispute_charge'
  | 'request_refund'
  | 'general_inquiry';

export interface CallMission {
  id: string;
  userId: string;
  objective: CallObjective;
  targetNumber: string;
  targetEntity: string;            // "Comcast retention"
  briefing: string;                // one-paragraph user-facing summary
  script: string;                  // system prompt for the agent
  constraints: {
    maxDurationMinutes: number;
    budgetCeiling?: number;         // won't accept price above this
    budgetFloor?: number;           // won't settle for more than this
    doNotAgreeTo?: string[];        // ["new contract", "bundle upgrade"]
    mustExtract: string[];          // ["new_monthly_rate", "confirmation_number"]
  };
  context: Record<string, unknown>;
  status: CallStatus;
  createdAt: string;
  approvedAt?: string;
  startedAt?: string;
  endedAt?: string;
  outcome?: CallOutcome;
  transcript?: string;
  recordingUrl?: string;
}

export interface CallOutcome {
  success: boolean;
  extractedData: Record<string, unknown>;
  summary: string;
  savingsAmount?: number;
  followUpNeeded?: string;
}

// ─── Provider abstraction ───────────────────────────────────

export interface CallProvider {
  name: string;
  place(mission: CallMission): Promise<{ callId: string; status: CallStatus }>;
  cancel(callId: string): Promise<void>;
  getStatus(callId: string): Promise<{ status: CallStatus; outcome?: CallOutcome; transcript?: string }>;
}

class VAPIProvider implements CallProvider {
  name = 'vapi';
  private apiKey: string;
  private assistantId: string;

  constructor() {
    this.apiKey = process.env.VAPI_API_KEY || '';
    this.assistantId = process.env.VAPI_ASSISTANT_ID || '';
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async place(mission: CallMission): Promise<{ callId: string; status: CallStatus }> {
    if (!this.apiKey) throw new Error('VAPI_API_KEY not set');

    const res = await fetch('https://api.vapi.ai/call', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        assistantId: this.assistantId,
        customer: { number: mission.targetNumber },
        assistantOverrides: {
          model: {
            provider: 'anthropic',
            model: 'claude-sonnet-4-5',
            systemPrompt: mission.script,
            maxTokens: 512,
          },
          firstMessage: this.firstMessage(mission),
          endCallFunctionEnabled: true,
          endCallMessage: 'Thank you. Have a great day.',
          recordingEnabled: true,
          maxDurationSeconds: mission.constraints.maxDurationMinutes * 60,
        },
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`VAPI returned ${res.status}: ${body}`);
    }

    const data = (await res.json()) as { id: string; status: string };
    return {
      callId: data.id,
      status: this.mapStatus(data.status),
    };
  }

  async cancel(callId: string): Promise<void> {
    await fetch(`https://api.vapi.ai/call/${callId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${this.apiKey}` },
    });
  }

  async getStatus(
    callId: string
  ): Promise<{ status: CallStatus; outcome?: CallOutcome; transcript?: string }> {
    const res = await fetch(`https://api.vapi.ai/call/${callId}`, {
      headers: { Authorization: `Bearer ${this.apiKey}` },
    });

    if (!res.ok) throw new Error(`VAPI status ${res.status}`);
    const data = (await res.json()) as {
      status: string;
      transcript?: string;
      analysis?: { summary?: string; structuredData?: Record<string, unknown> };
      recordingUrl?: string;
    };

    const status = this.mapStatus(data.status);
    const outcome: CallOutcome | undefined = data.analysis
      ? {
          success: true,
          summary: data.analysis.summary ?? '',
          extractedData: data.analysis.structuredData ?? {},
        }
      : undefined;

    return { status, outcome, transcript: data.transcript };
  }

  private mapStatus(vapiStatus: string): CallStatus {
    switch (vapiStatus) {
      case 'queued':
      case 'ringing':
        return 'approved';
      case 'in-progress':
        return 'in_progress';
      case 'ended':
      case 'completed':
        return 'completed';
      case 'failed':
      case 'no-answer':
      case 'busy':
        return 'failed';
      default:
        return 'draft';
    }
  }

  private firstMessage(mission: CallMission): string {
    const prefixes: Record<CallObjective, string> = {
      negotiate_bill: 'Hi, I was hoping to speak with someone about my bill.',
      cancel_subscription: 'Hi, I need to cancel my subscription.',
      book_appointment: `Hi, I'd like to book an appointment.`,
      dispute_charge: 'Hi, I need to dispute a charge on my account.',
      request_refund: 'Hi, I need to request a refund.',
      general_inquiry: 'Hi, I have a quick question about my account.',
    };
    return prefixes[mission.objective];
  }
}

// ─── Service ────────────────────────────────────────────────

class CallAgentService {
  private missions = new Map<string, CallMission>();
  private provider: CallProvider = new VAPIProvider();

  getProvider(): CallProvider {
    return this.provider;
  }

  setProvider(provider: CallProvider): void {
    this.provider = provider;
  }

  createMission(input: Omit<CallMission, 'id' | 'status' | 'createdAt'>): CallMission {
    const mission: CallMission = {
      ...input,
      id: uuidv4(),
      status: 'draft',
      createdAt: new Date().toISOString(),
    };
    this.missions.set(mission.id, mission);
    return mission;
  }

  getMission(id: string): CallMission | null {
    return this.missions.get(id) ?? null;
  }

  listMissions(userId: string): CallMission[] {
    return Array.from(this.missions.values())
      .filter(m => m.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async approve(id: string): Promise<CallMission> {
    const mission = this.missions.get(id);
    if (!mission) throw new Error(`Mission ${id} not found`);
    if (mission.status !== 'draft') throw new Error(`Mission is ${mission.status}, not draft`);

    mission.status = 'approved';
    mission.approvedAt = new Date().toISOString();

    // Place the call
    try {
      const { callId, status } = await this.provider.place(mission);
      mission.status = status;
      mission.startedAt = new Date().toISOString();
      mission.context.providerCallId = callId;

      // Poll for completion in background
      this.pollUntilComplete(mission).catch(err =>
        console.error('[CallAgent] Polling error:', err)
      );
    } catch (err) {
      mission.status = 'failed';
      mission.outcome = {
        success: false,
        extractedData: {},
        summary: `Failed to place call: ${(err as Error).message}`,
      };
    }

    return mission;
  }

  async cancel(id: string): Promise<CallMission> {
    const mission = this.missions.get(id);
    if (!mission) throw new Error(`Mission ${id} not found`);

    const providerCallId = mission.context.providerCallId as string | undefined;
    if (providerCallId && (mission.status === 'in_progress' || mission.status === 'approved')) {
      await this.provider.cancel(providerCallId);
    }

    mission.status = 'cancelled';
    mission.endedAt = new Date().toISOString();
    return mission;
  }

  private async pollUntilComplete(mission: CallMission): Promise<void> {
    const providerCallId = mission.context.providerCallId as string | undefined;
    if (!providerCallId) return;

    for (let i = 0; i < 180; i++) {
      await new Promise(r => setTimeout(r, 5000)); // 5s poll

      try {
        const { status, outcome, transcript } = await this.provider.getStatus(providerCallId);
        mission.status = status;
        if (transcript) mission.transcript = transcript;
        if (outcome) mission.outcome = outcome;

        if (status === 'completed' || status === 'failed' || status === 'cancelled') {
          mission.endedAt = new Date().toISOString();
          return;
        }
      } catch (err) {
        console.warn(`[CallAgent] Poll error (attempt ${i}):`, err);
      }
    }
    mission.status = 'failed';
    mission.outcome = {
      success: false,
      extractedData: {},
      summary: 'Call polling timed out after 15 minutes',
    };
    mission.endedAt = new Date().toISOString();
  }
}

export const callAgent = new CallAgentService();

// ─── Helpers ────────────────────────────────────────────────

/**
 * Build a bill-negotiation mission ready for user approval.
 */
export function buildNegotiationMission(input: {
  userId: string;
  targetNumber: string;
  provider: string;
  currentRate: number;
  previousRate: number;
  competitorOffer?: { provider: string; rate: number };
  accountNumber?: string;
}): CallMission {
  const { userId, targetNumber, provider, currentRate, previousRate, competitorOffer, accountNumber } = input;

  const competitorLine = competitorOffer
    ? `Reference the competitor offer from ${competitorOffer.provider} at $${competitorOffer.rate}.`
    : '';

  return callAgent.createMission({
    userId,
    objective: 'negotiate_bill',
    targetNumber,
    targetEntity: `${provider} retention`,
    briefing: `Call ${provider} retention. Goal: reduce bill from $${currentRate} back to $${previousRate} or lower. ${competitorLine}`,
    script: `You are calling ${provider} on behalf of the user. Your goals:
1. Ask to speak with retention / customer loyalty.
2. Explain the recent price increase from $${previousRate} to $${currentRate} is unacceptable.
3. ${competitorLine}
4. Request a price match or discount. Do NOT agree to a new contract or bundle upgrade.
5. If offered a discount, accept anything below $${previousRate + 5}.
6. Get a confirmation number.

Be polite but firm. Do not disclose the user's SSN, full DOB, or payment info — you don't have them.
If asked for the account number, provide: ${accountNumber || '(ask to verify by account holder name only)'}.
When you have the new rate and a confirmation number, end the call courteously.`,
    constraints: {
      maxDurationMinutes: 30,
      budgetCeiling: currentRate,
      budgetFloor: previousRate + 10,
      doNotAgreeTo: ['new contract', 'longer commitment', 'bundle upgrade', 'equipment upgrade'],
      mustExtract: ['new_monthly_rate', 'confirmation_number', 'effective_date'],
    },
    context: { provider, currentRate, previousRate, competitorOffer, accountNumber },
  });
}
