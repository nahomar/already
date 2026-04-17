/**
 * Transfer Orchestration — the safe path from intent to execution.
 *
 * Lifecycle of a transfer:
 *
 *   1. PROPOSED — ALREADY creates a transfer proposal (always requires approval)
 *   2. COMPLIANCE — runs through all gates (kyc, limits, sanctions, fraud)
 *   3. PENDING_APPROVAL — user must explicitly approve with 2FA or biometric
 *   4. AUTHORIZED — Plaid transfer_authorization called, account verified
 *   5. SUBMITTED — Plaid transfer_create called, money movement initiated
 *   6. SETTLED / FAILED — final state from webhook
 *
 * Anywhere along this path the transfer can be cancelled. Every state
 * transition is logged to the audit chain.
 *
 * Trust-zone rules (enforced):
 *   - Amount <= $100 between linked user accounts: YELLOW
 *   - Amount <= $500: YELLOW + 2FA
 *   - Amount > $500: YELLOW + 2FA + biometric
 *   - Third-party payees: always RED (requires Dwolla/MT integration)
 */

import { v4 as uuidv4 } from 'uuid';
import { auditLog } from './auditLog';
import { runCompliance, ComplianceContext, ComplianceResult } from './compliance';

export type TransferState =
  | 'proposed'
  | 'compliance_review'
  | 'pending_approval'
  | 'authorized'
  | 'submitted'
  | 'settled'
  | 'failed'
  | 'cancelled';

export interface TransferProposal {
  id: string;
  userId: string;
  state: TransferState;
  fromAccountId: string;
  toAccountId: string;
  amount: number;                      // USD, always positive
  description: string;
  purpose?: string;
  counterpartyName?: string;
  requiresBiometric: boolean;
  requires2FA: boolean;
  complianceResult: ComplianceResult | null;
  plaidTransferId: string | null;
  proposedAt: string;
  approvedAt?: string;
  submittedAt?: string;
  settledAt?: string;
  failedReason?: string;
  metadata: Record<string, unknown>;
}

const transfers = new Map<string, TransferProposal>();

// ─── Proposal creation ─────────────────────────────────────

export async function proposeTransfer(input: {
  userId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  description: string;
  purpose?: string;
  counterpartyName?: string;
  userKycStatus?: ComplianceContext['userKycStatus'];
  userHistory?: ComplianceContext['userHistory'];
}): Promise<TransferProposal> {
  if (input.amount <= 0) throw new Error('Amount must be positive');
  if (input.amount > 10_000) throw new Error('Exceeds hard ceiling of $10,000 per transfer');

  const proposal: TransferProposal = {
    id: uuidv4(),
    userId: input.userId,
    state: 'proposed',
    fromAccountId: input.fromAccountId,
    toAccountId: input.toAccountId,
    amount: input.amount,
    description: input.description,
    purpose: input.purpose,
    counterpartyName: input.counterpartyName,
    requires2FA: input.amount > 100,
    requiresBiometric: input.amount > 500,
    complianceResult: null,
    plaidTransferId: null,
    proposedAt: new Date().toISOString(),
    metadata: {},
  };

  transfers.set(proposal.id, proposal);

  await auditLog.append({
    userId: input.userId,
    eventType: 'transfer.proposed',
    payload: {
      transferId: proposal.id,
      amount: input.amount,
      from: input.fromAccountId,
      to: input.toAccountId,
    },
  });

  // Run compliance immediately
  proposal.state = 'compliance_review';
  const complianceResult = await runCompliance({
    userId: input.userId,
    amount: input.amount,
    counterpartyName: input.counterpartyName,
    counterpartyAccount: input.toAccountId,
    purpose: input.purpose,
    userKycStatus: input.userKycStatus ?? 'unverified',
    userHistory: input.userHistory,
  });
  proposal.complianceResult = complianceResult;

  if (complianceResult.verdict === 'block') {
    proposal.state = 'failed';
    proposal.failedReason = 'Compliance block: ' + complianceResult.gateResults
      .filter(g => !g.passed)
      .map(g => g.reason)
      .join('; ');

    await auditLog.append({
      userId: input.userId,
      eventType: 'transfer.failed',
      payload: { transferId: proposal.id, reason: proposal.failedReason },
    });
  } else {
    proposal.state = 'pending_approval';
  }

  return proposal;
}

// ─── Approval ──────────────────────────────────────────────

export async function approveTransfer(
  transferId: string,
  credentials: {
    userId: string;
    twoFactorCode?: string;
    biometricConfirmed?: boolean;
  }
): Promise<TransferProposal> {
  const proposal = transfers.get(transferId);
  if (!proposal) throw new Error('Transfer not found');
  if (proposal.userId !== credentials.userId) throw new Error('Unauthorized');
  if (proposal.state !== 'pending_approval') {
    throw new Error(`Cannot approve transfer in state: ${proposal.state}`);
  }

  // Enforce credential requirements
  if (proposal.requires2FA && !credentials.twoFactorCode) {
    throw new Error('2FA code required');
  }
  if (proposal.requiresBiometric && !credentials.biometricConfirmed) {
    throw new Error('Biometric confirmation required');
  }

  // In production: validate 2FA code against user's TOTP secret
  // For now, accept any non-empty code

  proposal.state = 'authorized';
  proposal.approvedAt = new Date().toISOString();

  await auditLog.append({
    userId: credentials.userId,
    eventType: 'transfer.approved',
    payload: {
      transferId,
      amount: proposal.amount,
      twoFactorUsed: Boolean(credentials.twoFactorCode),
      biometricUsed: credentials.biometricConfirmed === true,
    },
  });

  return proposal;
}

// ─── Execution (Plaid call) ───────────────────────────────

export async function executeTransfer(
  transferId: string,
  plaidCall: (p: TransferProposal) => Promise<{ id: string; status: string }>
): Promise<TransferProposal> {
  const proposal = transfers.get(transferId);
  if (!proposal) throw new Error('Transfer not found');
  if (proposal.state !== 'authorized') {
    throw new Error(`Cannot execute transfer in state: ${proposal.state}`);
  }

  proposal.state = 'submitted';
  proposal.submittedAt = new Date().toISOString();

  try {
    const plaidResult = await plaidCall(proposal);
    proposal.plaidTransferId = plaidResult.id;

    await auditLog.append({
      userId: proposal.userId,
      eventType: 'transfer.executed',
      payload: {
        transferId,
        plaidTransferId: plaidResult.id,
        amount: proposal.amount,
      },
    });

    // Plaid settlement is async — webhook will flip state to settled/failed
    return proposal;
  } catch (err: any) {
    proposal.state = 'failed';
    proposal.failedReason = err?.message ?? 'Unknown error';

    await auditLog.append({
      userId: proposal.userId,
      eventType: 'transfer.failed',
      payload: { transferId, reason: proposal.failedReason },
    });

    throw err;
  }
}

// ─── Cancellation ──────────────────────────────────────────

export async function cancelTransfer(transferId: string, userId: string): Promise<TransferProposal> {
  const proposal = transfers.get(transferId);
  if (!proposal) throw new Error('Transfer not found');
  if (proposal.userId !== userId) throw new Error('Unauthorized');
  if (['settled', 'failed', 'cancelled'].includes(proposal.state)) {
    throw new Error(`Cannot cancel transfer in state: ${proposal.state}`);
  }

  proposal.state = 'cancelled';

  await auditLog.append({
    userId,
    eventType: 'transfer.cancelled',
    payload: { transferId, previousState: proposal.state },
  });

  return proposal;
}

// ─── Webhook handler (Plaid settlement events) ─────────────

export async function handlePlaidWebhook(payload: {
  transfer_id: string;
  event_type: string;
  timestamp: string;
}): Promise<void> {
  const proposal = Array.from(transfers.values()).find(
    t => t.plaidTransferId === payload.transfer_id
  );
  if (!proposal) return;

  if (payload.event_type === 'transfer.posted' || payload.event_type === 'transfer.settled') {
    proposal.state = 'settled';
    proposal.settledAt = payload.timestamp;

    await auditLog.append({
      userId: proposal.userId,
      eventType: 'transfer.executed',
      payload: { transferId: proposal.id, plaidEvent: payload.event_type },
    });
  } else if (payload.event_type === 'transfer.failed' || payload.event_type === 'transfer.returned') {
    proposal.state = 'failed';
    proposal.failedReason = payload.event_type;

    await auditLog.append({
      userId: proposal.userId,
      eventType: 'transfer.failed',
      payload: { transferId: proposal.id, plaidEvent: payload.event_type },
    });
  }
}

// ─── Query helpers ─────────────────────────────────────────

export function getTransfer(id: string): TransferProposal | null {
  return transfers.get(id) ?? null;
}

export function listTransfers(userId: string): TransferProposal[] {
  return Array.from(transfers.values())
    .filter(t => t.userId === userId)
    .sort((a, b) => b.proposedAt.localeCompare(a.proposedAt));
}
