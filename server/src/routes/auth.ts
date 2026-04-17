import { Router } from 'express';
import { createOAuth2Client, getAuthUrl, startGmailPolling } from '../services/integrations/gmail';
import { OAuth2Client } from 'google-auth-library';

const router = Router();

// Store OAuth clients per user (in production, persist tokens to DB)
const oauthClients = new Map<string, OAuth2Client>();

// GET /api/auth/google — start OAuth flow
router.get('/google', (req, res) => {
  const oauth2Client = createOAuth2Client();
  const url = getAuthUrl(oauth2Client);

  // Store temporarily (in production, use session)
  oauthClients.set('pending', oauth2Client);

  res.json({ authUrl: url });
});

// GET /api/auth/google/callback — OAuth callback
router.get('/google/callback', async (req, res) => {
  const code = req.query.code as string;
  if (!code) {
    return res.status(400).json({ error: 'Missing authorization code' });
  }

  const oauth2Client = oauthClients.get('pending');
  if (!oauth2Client) {
    return res.status(400).json({ error: 'No pending OAuth flow' });
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    // Move from pending to active
    oauthClients.delete('pending');
    oauthClients.set('demo-user', oauth2Client);

    // Start Gmail polling
    startGmailPolling(oauth2Client, 'demo-user', 60000);

    res.send(`
      <html><body style="background:#050508;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column">
        <h1 style="color:#30D158">✓ Connected to Google</h1>
        <p>Gmail polling started. You can close this window.</p>
        <p style="color:#6366F1">ALREADY is now watching your inbox.</p>
      </body></html>
    `);
  } catch (err: any) {
    console.error('[Auth] Token exchange error:', err.message);
    res.status(500).json({ error: 'Token exchange failed' });
  }
});

// GET /api/auth/status — check connection status
router.get('/status', (req, res) => {
  const isConnected = oauthClients.has('demo-user');
  res.json({
    google: isConnected ? 'connected' : 'disconnected',
  });
});

export { oauthClients };
export default router;
