/**
 * Gmail Push Notifications — real-time email arrival.
 *
 * Replaces 60-second polling with Google Cloud Pub/Sub push.
 * When a new email arrives, Google pushes a webhook to /api/webhooks/gmail
 * and the signal is ingested in <2 seconds instead of up to 60.
 *
 * Setup (production):
 *   1. Create Pub/Sub topic: projects/{PROJECT_ID}/topics/already-gmail
 *   2. Grant gmail-api-push@system.gserviceaccount.com as publisher
 *   3. Create push subscription → https://{domain}/api/webhooks/gmail
 *   4. Call gmail.users.watch() with the topic name — returns historyId
 *   5. Re-watch every 7 days (Gmail's expiration)
 *
 * Reference: https://developers.google.com/gmail/api/guides/push
 */

import { Router } from 'express';
import { google, gmail_v1 } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { v4 as uuidv4 } from 'uuid';
import { processSignal, SignalInput } from '../ai/pipeline';

const router = Router();

interface WatchedUser {
  userId: string;
  emailAddress: string;
  historyId: string;
  oauth: OAuth2Client;
  watchExpiration: number;   // epoch ms
  lastPushAt: number;
}

// Primary index: emailAddress → WatchedUser (for webhook lookup)
const byEmail = new Map<string, WatchedUser>();
// Secondary index: userId → emailAddress (for unwatch by userId)
const userToEmail = new Map<string, string>();

// Re-watch cron — refresh subscriptions before their 7-day expiration.
// Kicked off lazily on first watch; runs every hour.
let rewatchIntervalId: ReturnType<typeof setInterval> | null = null;

/**
 * Start watching a user's Gmail for push notifications.
 * Call this after OAuth completes.
 */
export async function startGmailWatch(
  oauth2Client: OAuth2Client,
  userId: string
): Promise<string> {
  const topicName = process.env.GMAIL_PUBSUB_TOPIC;
  if (!topicName) {
    console.warn('[GmailPush] GMAIL_PUBSUB_TOPIC not configured — falling back to polling');
    return '';
  }

  const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

  // Look up the actual email address for this OAuth token (needed as the webhook key).
  let emailAddress: string;
  try {
    const profile = await gmail.users.getProfile({ userId: 'me' });
    emailAddress = profile.data.emailAddress || '';
    if (!emailAddress) throw new Error('No emailAddress in profile');
  } catch (err) {
    console.error('[GmailPush] Failed to read profile:', err);
    throw err;
  }

  const watchRes = await gmail.users.watch({
    userId: 'me',
    requestBody: {
      topicName,
      labelIds: ['INBOX'],
      labelFilterAction: 'include',
    },
  });

  const historyId = watchRes.data.historyId || '';
  const expiration = parseInt(String(watchRes.data.expiration || '0'), 10);

  // Unindex any prior entries for this user under a different email
  const previousEmail = userToEmail.get(userId);
  if (previousEmail && previousEmail !== emailAddress) {
    byEmail.delete(previousEmail);
  }

  const entry: WatchedUser = {
    userId,
    emailAddress,
    historyId,
    oauth: oauth2Client,
    watchExpiration: expiration,
    lastPushAt: Date.now(),
  };

  byEmail.set(emailAddress, entry);
  userToEmail.set(userId, emailAddress);

  console.log(
    `[GmailPush] Watching ${emailAddress} (userId=${userId}, historyId=${historyId}, expires=${new Date(expiration).toISOString()})`
  );

  ensureRewatchDaemon();
  return historyId;
}

/**
 * Stop watching a user's Gmail.
 */
export async function stopGmailWatch(userId: string): Promise<void> {
  const email = userToEmail.get(userId);
  if (!email) return;

  const entry = byEmail.get(email);
  if (!entry) {
    userToEmail.delete(userId);
    return;
  }

  try {
    const gmail = google.gmail({ version: 'v1', auth: entry.oauth });
    await gmail.users.stop({ userId: 'me' });
  } catch (err) {
    console.warn('[GmailPush] Error calling users.stop:', err);
  }

  byEmail.delete(email);
  userToEmail.delete(userId);
  console.log(`[GmailPush] Unwatched ${email}`);
}

function ensureRewatchDaemon(): void {
  if (rewatchIntervalId) return;

  rewatchIntervalId = setInterval(async () => {
    const now = Date.now();
    const refreshThreshold = 24 * 60 * 60 * 1000; // refresh if <24h to expiry

    for (const [email, entry] of byEmail) {
      if (entry.watchExpiration - now > refreshThreshold) continue;

      try {
        console.log(`[GmailPush] Refreshing watch for ${email}`);
        await startGmailWatch(entry.oauth, entry.userId);
      } catch (err) {
        console.error(`[GmailPush] Re-watch failed for ${email}:`, err);
      }
    }
  }, 60 * 60 * 1000); // hourly
}

// ─── Webhook handler ────────────────────────────────────────

interface PubSubPushBody {
  message: {
    data: string;          // base64-encoded JSON
    messageId: string;
    publishTime: string;
    attributes?: Record<string, string>;
  };
  subscription: string;
}

interface GmailPushPayload {
  emailAddress: string;
  historyId: string;
}

/**
 * Webhook endpoint Google Pub/Sub calls when new emails arrive.
 */
router.post('/webhooks/gmail', async (req, res) => {
  try {
    const body = req.body as PubSubPushBody;
    const message = body?.message;
    if (!message?.data) {
      return res.status(400).send('Invalid Pub/Sub payload');
    }

    let decoded: GmailPushPayload;
    try {
      decoded = JSON.parse(Buffer.from(message.data, 'base64').toString('utf-8'));
    } catch (err) {
      return res.status(400).send('Malformed Pub/Sub data');
    }

    const { emailAddress, historyId: newHistoryId } = decoded;
    if (!emailAddress) {
      return res.status(400).send('Missing emailAddress');
    }

    const entry = byEmail.get(emailAddress);
    if (!entry) {
      console.warn(`[GmailPush] No watcher for ${emailAddress}`);
      // Acknowledge anyway so Pub/Sub doesn't retry forever
      return res.status(200).send('No watcher');
    }

    // ACK fast — do actual work async so Pub/Sub sees a quick response.
    res.status(200).send('OK');
    void processHistoryDelta(entry, newHistoryId);
  } catch (err: any) {
    console.error('[GmailPush] Webhook error:', err?.message || err);
    res.status(500).send('Error');
  }
});

async function processHistoryDelta(entry: WatchedUser, newHistoryId: string): Promise<void> {
  const gmail = google.gmail({ version: 'v1', auth: entry.oauth });
  const startHistoryId = entry.historyId;

  // Update historyId BEFORE fetching to prevent double-processing on overlapping pushes.
  entry.historyId = newHistoryId;
  entry.lastPushAt = Date.now();

  if (!startHistoryId || startHistoryId === newHistoryId) {
    return;
  }

  try {
    const historyRes = await gmail.users.history.list({
      userId: 'me',
      startHistoryId,
      historyTypes: ['messageAdded'],
    });

    const additions = historyRes.data.history?.flatMap(h => h.messagesAdded || []) || [];
    const seenIds = new Set<string>();

    for (const added of additions) {
      const messageId = added.message?.id;
      if (!messageId || seenIds.has(messageId)) continue;
      seenIds.add(messageId);

      try {
        await ingestMessage(gmail, entry, messageId);
      } catch (err) {
        console.error(`[GmailPush] Failed to ingest message ${messageId}:`, err);
      }
    }
  } catch (err) {
    console.error(`[GmailPush] history.list failed for ${entry.emailAddress}:`, err);
    // On 404 "historyId too old", reset by re-watching
    if (isHistoryIdExpired(err)) {
      console.warn(`[GmailPush] historyId expired — re-watching ${entry.emailAddress}`);
      try {
        await startGmailWatch(entry.oauth, entry.userId);
      } catch (rewatchErr) {
        console.error('[GmailPush] Re-watch after expiry failed:', rewatchErr);
      }
    }
  }
}

function isHistoryIdExpired(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: number; status?: number };
  return e.code === 404 || e.status === 404;
}

async function ingestMessage(
  gmail: gmail_v1.Gmail,
  entry: WatchedUser,
  messageId: string
): Promise<void> {
  const msg = await gmail.users.messages.get({
    userId: 'me',
    id: messageId,
    format: 'metadata',
    metadataHeaders: ['From', 'To', 'Subject', 'Date'],
  });

  const headers = msg.data.payload?.headers || [];
  const getHeader = (n: string) =>
    headers.find(h => h.name?.toLowerCase() === n.toLowerCase())?.value || '';

  const labelIds = msg.data.labelIds || [];
  // Skip non-inbox items (drafts, sent, etc.)
  if (!labelIds.includes('INBOX')) return;

  const signal: SignalInput = {
    id: uuidv4(),
    userId: entry.userId,
    sourceType: 'email',
    signalType: 'email.received',
    categoryId: 'work',
    payload: {
      messageId,
      from: getHeader('From'),
      to: getHeader('To'),
      subject: getHeader('Subject'),
      date: getHeader('Date'),
      snippet: msg.data.snippet || '',
      labels: labelIds,
      threadId: msg.data.threadId,
    },
  };

  processSignal(signal).catch(err =>
    console.error('[GmailPush] Pipeline error:', err)
  );
}

/**
 * Diagnostic: list currently watched users.
 */
router.get('/webhooks/gmail/status', (_req, res) => {
  const watchers = Array.from(byEmail.values()).map(entry => ({
    userId: entry.userId,
    emailAddress: entry.emailAddress,
    historyId: entry.historyId,
    watchExpiration: new Date(entry.watchExpiration).toISOString(),
    lastPushAt: new Date(entry.lastPushAt).toISOString(),
  }));
  res.json({ count: watchers.length, watchers });
});

export default router;
