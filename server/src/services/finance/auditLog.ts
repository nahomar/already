/**
 * Immutable Audit Log — every financial event is recorded here.
 *
 * Requirements for financial audit trails (per SOC 2, NACHA for ACH,
 * and regulatory best practice):
 *   1. Append-only
 *   2. Hash-chained (each entry commits the previous entry's hash)
 *   3. Timestamped with both wall clock and monotonic sequence
 *   4. Signed (optional, HMAC with server secret — detects tampering)
 *   5. Exportable in a standard format (JSONL)
 *
 * Storage: in-memory for MVP, persistent file for dev, PostgreSQL with
 * immutable row-level security in production.
 */

import { createHash, createHmac } from 'crypto';
import { promises as fs } from 'fs';
import { join } from 'path';

export type AuditEventType =
  | 'account.linked'
  | 'account.unlinked'
  | 'transfer.proposed'
  | 'transfer.approved'
  | 'transfer.rejected'
  | 'transfer.executed'
  | 'transfer.failed'
  | 'transfer.cancelled'
  | 'authorization.granted'
  | 'authorization.revoked'
  | 'limit.updated'
  | 'kyc.passed'
  | 'kyc.failed'
  | 'aml.flagged';

export interface AuditEntry {
  sequence: number;
  timestamp: string;
  userId: string;
  eventType: AuditEventType;
  payload: Record<string, unknown>;
  previousHash: string;
  entryHash: string;
  signature: string;
}

const LOG_PATH = process.env.ALREADY_AUDIT_LOG_PATH || '/tmp/already-audit.log';
const SIGNING_SECRET = process.env.ALREADY_AUDIT_SECRET || 'dev-audit-secret';

class AuditLogService {
  private chain: AuditEntry[] = [];
  private nextSequence = 1;
  private ready: Promise<void>;

  constructor() {
    this.ready = this.load();
  }

  private async load(): Promise<void> {
    try {
      const contents = await fs.readFile(LOG_PATH, 'utf-8');
      for (const line of contents.split('\n').filter(Boolean)) {
        try {
          const entry = JSON.parse(line) as AuditEntry;
          this.chain.push(entry);
          this.nextSequence = Math.max(this.nextSequence, entry.sequence + 1);
        } catch {
          console.warn('[Audit] Skipping corrupt line in log');
        }
      }
      console.log(`[Audit] Loaded ${this.chain.length} entries from ${LOG_PATH}`);
    } catch (err: any) {
      if (err.code !== 'ENOENT') {
        console.error('[Audit] Failed to load log:', err);
      }
    }
  }

  /**
   * Append a new audit event. Hash-chained + signed.
   */
  async append(input: {
    userId: string;
    eventType: AuditEventType;
    payload: Record<string, unknown>;
  }): Promise<AuditEntry> {
    await this.ready;

    const previousHash = this.chain.length > 0
      ? this.chain[this.chain.length - 1].entryHash
      : '0'.repeat(64);

    const entry: AuditEntry = {
      sequence: this.nextSequence++,
      timestamp: new Date().toISOString(),
      userId: input.userId,
      eventType: input.eventType,
      payload: input.payload,
      previousHash,
      entryHash: '',     // filled below
      signature: '',
    };

    // Compute entry hash
    const hashInput = JSON.stringify({
      sequence: entry.sequence,
      timestamp: entry.timestamp,
      userId: entry.userId,
      eventType: entry.eventType,
      payload: entry.payload,
      previousHash: entry.previousHash,
    });

    entry.entryHash = createHash('sha256').update(hashInput).digest('hex');
    entry.signature = createHmac('sha256', SIGNING_SECRET).update(entry.entryHash).digest('hex');

    this.chain.push(entry);

    // Append to disk
    try {
      await fs.appendFile(LOG_PATH, JSON.stringify(entry) + '\n', { mode: 0o640 });
    } catch (err) {
      console.error('[Audit] Failed to persist entry (kept in memory):', err);
    }

    return entry;
  }

  /**
   * Verify the integrity of the audit chain.
   * Returns the first broken entry if any, or null if clean.
   */
  verify(): { broken: AuditEntry | null; verifiedCount: number } {
    let expectedPrevious = '0'.repeat(64);
    for (const entry of this.chain) {
      if (entry.previousHash !== expectedPrevious) {
        return { broken: entry, verifiedCount: entry.sequence - 1 };
      }

      const recomputed = createHash('sha256').update(JSON.stringify({
        sequence: entry.sequence,
        timestamp: entry.timestamp,
        userId: entry.userId,
        eventType: entry.eventType,
        payload: entry.payload,
        previousHash: entry.previousHash,
      })).digest('hex');

      if (recomputed !== entry.entryHash) {
        return { broken: entry, verifiedCount: entry.sequence - 1 };
      }

      const expectedSig = createHmac('sha256', SIGNING_SECRET).update(entry.entryHash).digest('hex');
      if (expectedSig !== entry.signature) {
        return { broken: entry, verifiedCount: entry.sequence - 1 };
      }

      expectedPrevious = entry.entryHash;
    }
    return { broken: null, verifiedCount: this.chain.length };
  }

  query(filter: { userId?: string; eventType?: AuditEventType; since?: string }): AuditEntry[] {
    return this.chain.filter(e => {
      if (filter.userId && e.userId !== filter.userId) return false;
      if (filter.eventType && e.eventType !== filter.eventType) return false;
      if (filter.since && e.timestamp < filter.since) return false;
      return true;
    });
  }

  stats(): { totalEntries: number; firstEntryAt: string | null; lastEntryAt: string | null; chainIntact: boolean } {
    const verification = this.verify();
    return {
      totalEntries: this.chain.length,
      firstEntryAt: this.chain[0]?.timestamp ?? null,
      lastEntryAt: this.chain[this.chain.length - 1]?.timestamp ?? null,
      chainIntact: verification.broken === null,
    };
  }
}

export const auditLog = new AuditLogService();

// Expose the log path for diagnostics (the file can be shipped to the user or a SOC auditor)
export const AUDIT_LOG_PATH = LOG_PATH;
export { join as _pathJoin };
