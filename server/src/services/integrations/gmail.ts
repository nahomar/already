import { google, gmail_v1 } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { v4 as uuidv4 } from 'uuid';
import { processSignal, SignalInput } from '../ai/pipeline';

let pollInterval: ReturnType<typeof setInterval> | null = null;
let lastHistoryId: string | null = null;

export function createOAuth2Client(): OAuth2Client {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3001/api/auth/google/callback'
  );
}

export function getAuthUrl(oauth2Client: OAuth2Client): string {
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/calendar.readonly',
      'https://www.googleapis.com/auth/userinfo.email',
    ],
  });
}

interface ParsedEmail {
  id: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  date: string;
  hasAttachments: boolean;
  attachments: { name: string; mimeType: string; size: number }[];
  isUnread: boolean;
  labels: string[];
}

function getHeader(headers: gmail_v1.Schema$MessagePartHeader[], name: string): string {
  return headers?.find(h => h.name?.toLowerCase() === name.toLowerCase())?.value || '';
}

function extractBody(payload: gmail_v1.Schema$MessagePart): string {
  if (payload.body?.data) {
    return Buffer.from(payload.body.data, 'base64url').toString('utf-8');
  }
  if (payload.parts) {
    // Prefer text/plain, fall back to text/html
    const textPart = payload.parts.find(p => p.mimeType === 'text/plain');
    if (textPart?.body?.data) {
      return Buffer.from(textPart.body.data, 'base64url').toString('utf-8');
    }
    const htmlPart = payload.parts.find(p => p.mimeType === 'text/html');
    if (htmlPart?.body?.data) {
      const html = Buffer.from(htmlPart.body.data, 'base64url').toString('utf-8');
      return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    // Recurse into multipart
    for (const part of payload.parts) {
      const body = extractBody(part);
      if (body) return body;
    }
  }
  return '';
}

function extractAttachments(payload: gmail_v1.Schema$MessagePart): ParsedEmail['attachments'] {
  const attachments: ParsedEmail['attachments'] = [];
  if (payload.parts) {
    for (const part of payload.parts) {
      if (part.filename && part.filename.length > 0) {
        attachments.push({
          name: part.filename,
          mimeType: part.mimeType || 'application/octet-stream',
          size: part.body?.size || 0,
        });
      }
      // Recurse
      attachments.push(...extractAttachments(part));
    }
  }
  return attachments;
}

async function fetchNewEmails(gmail: gmail_v1.Gmail, maxResults: number = 5): Promise<ParsedEmail[]> {
  const parsed: ParsedEmail[] = [];

  const listRes = await gmail.users.messages.list({
    userId: 'me',
    maxResults,
    q: 'is:unread newer_than:1d',
  });

  const messages = listRes.data.messages || [];

  for (const msg of messages) {
    try {
      const fullMsg = await gmail.users.messages.get({
        userId: 'me',
        id: msg.id!,
        format: 'full',
      });

      const headers = fullMsg.data.payload?.headers || [];
      const attachments = extractAttachments(fullMsg.data.payload!);

      parsed.push({
        id: fullMsg.data.id!,
        from: getHeader(headers, 'From'),
        to: getHeader(headers, 'To'),
        subject: getHeader(headers, 'Subject'),
        body: extractBody(fullMsg.data.payload!).substring(0, 2000), // Limit body size
        date: getHeader(headers, 'Date'),
        hasAttachments: attachments.length > 0,
        attachments,
        isUnread: (fullMsg.data.labelIds || []).includes('UNREAD'),
        labels: fullMsg.data.labelIds || [],
      });
    } catch (err) {
      console.error(`[Gmail] Error fetching message ${msg.id}:`, err);
    }
  }

  return parsed;
}

export async function startGmailPolling(
  oauth2Client: OAuth2Client,
  userId: string,
  intervalMs: number = 60000
): Promise<void> {
  const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
  const processedIds = new Set<string>();

  console.log('[Gmail] Starting email polling every', intervalMs / 1000, 'seconds');

  async function poll() {
    try {
      const emails = await fetchNewEmails(gmail);

      for (const email of emails) {
        if (processedIds.has(email.id)) continue;
        processedIds.add(email.id);

        console.log(`[Gmail] New email: "${email.subject}" from ${email.from}`);

        const signal: SignalInput = {
          id: uuidv4(),
          userId,
          sourceType: 'email',
          signalType: 'email.received',
          categoryId: categorizeEmail(email),
          payload: {
            from: email.from,
            subject: email.subject,
            body: email.body,
            date: email.date,
            hasAttachments: email.hasAttachments,
            attachments: email.attachments,
            labels: email.labels,
          },
        };

        processSignal(signal).catch(err =>
          console.error('[Gmail] Pipeline error:', err.message)
        );
      }
    } catch (err: any) {
      console.error('[Gmail] Polling error:', err.message);
    }
  }

  // Initial poll
  await poll();

  // Start interval
  pollInterval = setInterval(poll, intervalMs);
}

export function stopGmailPolling() {
  if (pollInterval) {
    clearInterval(pollInterval);
    pollInterval = null;
    console.log('[Gmail] Polling stopped');
  }
}

function categorizeEmail(email: ParsedEmail): string {
  const subject = email.subject.toLowerCase();
  const from = email.from.toLowerCase();

  if (subject.includes('meeting') || subject.includes('calendar') || subject.includes('schedule'))
    return 'work';
  if (subject.includes('invoice') || subject.includes('payment') || subject.includes('bill'))
    return 'finance';
  if (subject.includes('prescription') || subject.includes('appointment') || subject.includes('dr.'))
    return 'healthcare';
  if (subject.includes('flight') || subject.includes('booking') || subject.includes('hotel'))
    return 'travel';
  if (subject.includes('order') || subject.includes('shipped') || subject.includes('delivery'))
    return 'shopping';
  if (from.includes('insurance') || subject.includes('insurance') || subject.includes('policy'))
    return 'documents';

  return 'work'; // default
}
