/**
 * Finance endpoints — Plaid link, accounts, transfers, audit.
 * Mount at /api/finance.
 *
 * Every transfer goes through: propose → compliance → approve → execute.
 * Nothing moves without explicit user approval and a full audit trail.
 */

import { Router } from 'express';
import {
  createLinkToken,
  exchangePublicToken,
  getAccounts,
  syncTransactions,
  isPlaidConfigured,
  createTransfer,
} from '../services/finance/plaid';
import {
  proposeTransfer,
  approveTransfer,
  executeTransfer,
  cancelTransfer,
  handlePlaidWebhook,
  getTransfer,
  listTransfers,
} from '../services/finance/transfers';
import { auditLog } from '../services/finance/auditLog';

const router = Router();

// ─── Link flow ────────────────────────────────────────────

router.post('/link/token', async (req, res) => {
  if (!isPlaidConfigured()) {
    return res.status(503).json({
      error: 'Plaid not configured. Set PLAID_CLIENT_ID + PLAID_SECRET in server/.env',
    });
  }
  try {
    const userId = req.body.userId || 'demo-user';
    const token = await createLinkToken(userId);
    res.json({ linkToken: token });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

router.post('/link/exchange', async (req, res) => {
  try {
    const { publicToken, userId } = req.body as { publicToken: string; userId: string };
    const { accessToken, itemId } = await exchangePublicToken(publicToken);

    await auditLog.append({
      userId,
      eventType: 'account.linked',
      payload: { itemId },
    });

    // NOTE: in production, encrypt + persist accessToken keyed on userId.
    res.json({ ok: true, itemId, accessTokenLength: accessToken.length });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// ─── Accounts ─────────────────────────────────────────────

router.post('/accounts', async (req, res) => {
  try {
    const { accessToken } = req.body as { accessToken: string };
    const accounts = await getAccounts(accessToken);
    res.json({ accounts });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

router.post('/transactions/sync', async (req, res) => {
  try {
    const { accessToken, cursor } = req.body as { accessToken: string; cursor?: string };
    const result = await syncTransactions(accessToken, cursor);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// ─── Transfers ────────────────────────────────────────────

router.post('/transfers/propose', async (req, res) => {
  try {
    const proposal = await proposeTransfer(req.body);
    res.status(201).json(proposal);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

router.post('/transfers/:id/approve', async (req, res) => {
  try {
    const result = await approveTransfer(req.params.id, req.body);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

router.post('/transfers/:id/execute', async (req, res) => {
  try {
    const { accessToken, accountId, userName, authorizationId } = req.body as {
      accessToken: string;
      accountId: string;
      userName: string;
      authorizationId: string;
    };

    const proposal = await executeTransfer(req.params.id, async p => {
      const plaidTransfer = await createTransfer({
        accessToken,
        accountId,
        type: 'debit',
        amount: p.amount.toFixed(2),
        description: p.description,
        userName,
        authorizationId,
      });
      return { id: plaidTransfer.id, status: plaidTransfer.status };
    });

    res.json(proposal);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

router.post('/transfers/:id/cancel', async (req, res) => {
  try {
    const userId = req.body.userId || 'demo-user';
    const result = await cancelTransfer(req.params.id, userId);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

router.get('/transfers/:id', (req, res) => {
  const t = getTransfer(req.params.id);
  if (!t) return res.status(404).json({ error: 'Not found' });
  res.json(t);
});

router.get('/transfers', (req, res) => {
  const userId = (req.query.userId as string) || 'demo-user';
  res.json({ transfers: listTransfers(userId) });
});

// ─── Plaid webhooks ───────────────────────────────────────

router.post('/webhooks/plaid', async (req, res) => {
  try {
    if (req.body?.webhook_type === 'TRANSFER') {
      await handlePlaidWebhook({
        transfer_id: req.body.transfer_id,
        event_type: req.body.event_type,
        timestamp: req.body.timestamp ?? new Date().toISOString(),
      });
    }
    res.status(200).send('OK');
  } catch (err: any) {
    console.error('[Plaid webhook]', err);
    res.status(500).send('Error');
  }
});

// ─── Audit log ────────────────────────────────────────────

router.get('/audit/stats', (_req, res) => {
  res.json(auditLog.stats());
});

router.get('/audit/verify', (_req, res) => {
  const result = auditLog.verify();
  res.json({
    chainIntact: result.broken === null,
    verifiedCount: result.verifiedCount,
    firstBrokenSequence: result.broken?.sequence ?? null,
  });
});

router.get('/audit/query', (req, res) => {
  const entries = auditLog.query({
    userId: req.query.userId as string,
    eventType: req.query.eventType as any,
    since: req.query.since as string,
  });
  res.json({ entries, count: entries.length });
});

export default router;
