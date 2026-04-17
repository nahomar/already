/**
 * Compliance gate — KYC / AML / sanctions / fraud checks.
 *
 * Before any transfer is approved, it passes through a series of gates.
 * Each gate is a hook: in production, replace the stubs with real vendor
 * integrations (Persona, Alloy, Sardine, ComplyAdvantage, etc.).
 *
 * The philosophy: every transfer is guilty until proven innocent. One bad
 * approval costs more than blocking 100 good ones.
 */

import { auditLog } from './auditLog';

export type ComplianceVerdict = 'pass' | 'review' | 'block';

export interface ComplianceContext {
  userId: string;
  amount: number;            // USD
  counterpartyName?: string;
  counterpartyAccount?: string;
  purpose?: string;
  userKycStatus?: 'verified' | 'unverified' | 'expired';
  userHistory?: {
    totalTransfersLast30Days: number;
    totalAmountLast30Days: number;
    recentFailures: number;
  };
}

export interface ComplianceResult {
  verdict: ComplianceVerdict;
  gateResults: Array<{
    gate: string;
    passed: boolean;
    reason?: string;
  }>;
  reviewRequired: boolean;
}

type Gate = {
  name: string;
  check: (ctx: ComplianceContext) => Promise<{ passed: boolean; reason?: string; forceReview?: boolean }>;
};

const GATES: Gate[] = [
  {
    name: 'kyc_status',
    check: async (ctx) => {
      if (!ctx.userKycStatus || ctx.userKycStatus === 'unverified') {
        return { passed: false, reason: 'User KYC not completed' };
      }
      if (ctx.userKycStatus === 'expired') {
        return { passed: false, reason: 'User KYC expired — re-verification required' };
      }
      return { passed: true };
    },
  },

  {
    name: 'daily_limit',
    check: async (ctx) => {
      const DAILY_LIMIT = 5000; // $5k/day default
      if ((ctx.userHistory?.totalAmountLast30Days ?? 0) + ctx.amount > DAILY_LIMIT * 30) {
        return { passed: false, reason: `Would exceed 30-day cumulative limit ($${DAILY_LIMIT * 30})` };
      }
      return { passed: true };
    },
  },

  {
    name: 'large_amount_review',
    check: async (ctx) => {
      const REVIEW_THRESHOLD = 1000;
      if (ctx.amount >= REVIEW_THRESHOLD) {
        return {
          passed: true,
          forceReview: true,
          reason: `Amount ≥ $${REVIEW_THRESHOLD}; human review required`,
        };
      }
      return { passed: true };
    },
  },

  {
    name: 'ofac_sanctions',
    check: async (ctx) => {
      // Stub — in production, call Refinitiv / ComplyAdvantage / Chainalysis
      if (ctx.counterpartyName) {
        // Mock check — block obvious sanctioned names for demo
        const sanctioned = ['OFAC_TEST', 'SDN_LIST_EXAMPLE'];
        if (sanctioned.some(s => ctx.counterpartyName!.toUpperCase().includes(s))) {
          return { passed: false, reason: 'Counterparty on sanctions list' };
        }
      }
      return { passed: true };
    },
  },

  {
    name: 'velocity_check',
    check: async (ctx) => {
      const RECENT_TRANSFER_LIMIT = 10; // max 10 transfers/day
      if ((ctx.userHistory?.totalTransfersLast30Days ?? 0) >= RECENT_TRANSFER_LIMIT * 30) {
        return { passed: false, reason: 'Velocity limit: too many transfers recently' };
      }
      return { passed: true };
    },
  },

  {
    name: 'recent_failures',
    check: async (ctx) => {
      if ((ctx.userHistory?.recentFailures ?? 0) >= 3) {
        return {
          passed: true,
          forceReview: true,
          reason: '3+ recent transfer failures — human review required',
        };
      }
      return { passed: true };
    },
  },

  {
    name: 'fraud_scoring',
    check: async (ctx) => {
      // Stub — in production: Sardine, Stripe Radar, internal ML model
      // For now: round-number + unusual hour = review
      if (ctx.amount % 100 === 0 && ctx.amount >= 500) {
        return {
          passed: true,
          forceReview: true,
          reason: 'Round-number large amount — manual review suggested',
        };
      }
      return { passed: true };
    },
  },
];

export async function runCompliance(ctx: ComplianceContext): Promise<ComplianceResult> {
  const gateResults: ComplianceResult['gateResults'] = [];
  let reviewRequired = false;

  for (const gate of GATES) {
    const result = await gate.check(ctx);
    gateResults.push({ gate: gate.name, passed: result.passed, reason: result.reason });

    if (!result.passed) {
      await auditLog.append({
        userId: ctx.userId,
        eventType: 'aml.flagged',
        payload: { gate: gate.name, reason: result.reason, amount: ctx.amount },
      });
      return {
        verdict: 'block',
        gateResults,
        reviewRequired: false,
      };
    }

    if (result.forceReview) reviewRequired = true;
  }

  return {
    verdict: reviewRequired ? 'review' : 'pass',
    gateResults,
    reviewRequired,
  };
}
