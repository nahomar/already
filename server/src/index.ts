import dotenv from 'dotenv';
dotenv.config({ override: true });

import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { config } from './config';
import { setupWebSocket } from './ws/handler';
import signalRoutes from './routes/signals';
import actionRoutes from './routes/actions';
import authRoutes from './routes/auth';
import voiceRoutes from './routes/voice';
import visionRoutes from './routes/vision';
import researchRoutes from './services/ai/research';
import gmailPushRoutes from './services/integrations/gmailPush';
import callRoutes from './routes/calls';
import personRoutes from './routes/persons';
import safetyRoutes from './routes/safety';
import workerRoutes from './routes/workers';
import elevenlabsRoutes from './services/integrations/elevenlabs';
import missionRoutes from './routes/missions';
import deviceRoutes from './routes/devices';
import iotRoutes from './routes/iot';
import financeRoutes from './routes/finance';
import { fastPathStats } from './services/ai/fastPath';
import { memory } from './services/ai/memory';
import { startWorkers } from './workers';
import { iotMesh } from './services/iot/mesh';
import { matterAdapter } from './services/iot/matter';
import { zigbeeAdapter } from './services/iot/zigbee';
import { homekitAdapter } from './services/iot/homekit';
import { isPlaidConfigured } from './services/finance/plaid';

const app = express();
const server = createServer(app);

// Middleware
app.use(cors());
app.use(express.json());

// Root — friendly landing page so visiting the bare URL doesn't show "Cannot GET /"
app.get('/', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html><head><meta charset="utf-8"/><title>ALREADY</title>
<style>
  body{background:#050508;color:#fff;font-family:-apple-system,'SF Pro Display',sans-serif;
       margin:0;padding:40px;display:flex;align-items:center;justify-content:center;min-height:100vh}
  .card{max-width:520px;width:100%}
  .logo{width:64px;height:64px;border-radius:16px;
        background:linear-gradient(135deg,#6366F1,#A855F7);
        display:flex;align-items:center;justify-content:center;
        font-size:30px;font-weight:900;margin-bottom:24px}
  h1{font-family:Georgia,serif;font-size:36px;letter-spacing:-1px;margin:0 0 4px}
  .tag{font-family:Georgia,serif;font-style:italic;color:#A855F7;margin:0 0 32px}
  h2{font-size:11px;text-transform:uppercase;letter-spacing:1px;
     color:rgba(255,255,255,.3);margin:24px 0 8px}
  a{color:#6366F1;text-decoration:none;display:block;padding:10px 14px;
    background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.06);
    border-radius:10px;margin-bottom:6px;font-size:13px;font-family:'SF Mono',monospace}
  a:hover{background:rgba(99,102,241,.08);border-color:#6366F1}
  .dot{display:inline-block;width:6px;height:6px;border-radius:3px;
       background:#30D158;margin-right:8px;animation:pulse 2s infinite}
  @keyframes pulse{0%,100%{opacity:.4}50%{opacity:1}}
  .foot{margin-top:32px;font-size:11px;color:rgba(255,255,255,.2)}
</style></head>
<body><div class="card">
  <div class="logo">A</div>
  <h1>ALREADY</h1>
  <p class="tag">Life, handled.</p>

  <p><span class="dot"></span><span style="font-size:11px;color:#30D158;font-weight:700;letter-spacing:1px">THINKING</span></p>

  <h2>Diagnostics</h2>
  <a href="/api/health">GET /api/health</a>
  <a href="/api/health/features">GET /api/health/features</a>
  <a href="/api/health/fastpath">GET /api/health/fastpath</a>
  <a href="/api/workers">GET /api/workers</a>

  <h2>Data</h2>
  <a href="/api/actions">GET /api/actions</a>
  <a href="/api/devices">GET /api/devices?userId=demo-user</a>
  <a href="/api/persons">GET /api/persons?userId=demo-user</a>
  <a href="/api/iot/devices">GET /api/iot/devices</a>

  <h2>Finance</h2>
  <a href="/api/finance/audit/stats">GET /api/finance/audit/stats</a>
  <a href="/api/finance/audit/verify">GET /api/finance/audit/verify</a>

  <p class="foot">This server runs the ALREADY backend — AI signal pipeline, trust routing,
    memory, IoT mesh, finance audit. The mobile app lives separately.
    <br/><br/>
    Source: <a style="display:inline;padding:0;background:none;border:none" href="https://github.com/nahomar/already">github.com/nahomar/already</a>
  </p>
</div></body></html>`);
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/signals', signalRoutes);
app.use('/api/actions', actionRoutes);
app.use('/api/voice', voiceRoutes);
app.use('/api/vision', visionRoutes);
app.use('/api/research', researchRoutes);
app.use('/api/calls', callRoutes);
app.use('/api/persons', personRoutes);
app.use('/api/safety', safetyRoutes);
app.use('/api/workers', workerRoutes);
app.use('/api/voice/stream', elevenlabsRoutes);
app.use('/api/missions', missionRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/iot', iotRoutes);
app.use('/api/finance', financeRoutes);
// Gmail push webhook (Google Pub/Sub → /api/webhooks/gmail)
app.use('/api', gmailPushRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    name: 'ALREADY API',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    features: {
      claude: Boolean(config.anthropicApiKey),
      tavily: Boolean(process.env.TAVILY_API_KEY),
      brave: Boolean(process.env.BRAVE_API_KEY),
      googleOAuth: Boolean(process.env.GOOGLE_CLIENT_ID),
      gmailPush: Boolean(process.env.GMAIL_PUBSUB_TOPIC),
      weather: Boolean(process.env.OPENWEATHER_API_KEY),
      maps: Boolean(process.env.GOOGLE_MAPS_API_KEY),
    },
  });
});

// Diagnostics
app.get('/api/health/fastpath', (req, res) => {
  res.json(fastPathStats.snapshot());
});

app.get('/api/health/memory/:userId', async (req, res) => {
  try {
    const stats = await memory.stats(req.params.userId);
    res.json(stats);
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// Extend health payload with new feature flags
app.get('/api/health/features', (_req, res) => {
  res.json({
    vapi: Boolean(process.env.VAPI_API_KEY),
    elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY),
    homeAssistant: false,
    plaid: isPlaidConfigured(),
    matter: matterAdapter.isAvailable(),
    zigbee: zigbeeAdapter.isAvailable(),
    homekitBridge: homekitAdapter.isAvailable(),
  });
});

// WebSocket
const wss = new WebSocketServer({ server, path: '/ws' });
setupWebSocket(wss);

// IoT mesh — register protocol adapters, then start (each gracefully
// skips if its dependencies are missing)
iotMesh.registerAdapter(matterAdapter);
iotMesh.registerAdapter(zigbeeAdapter);
iotMesh.registerAdapter(homekitAdapter);
void iotMesh.start();

// Background workers — start AFTER server is up so cron jobs can fire safely
startWorkers();

// Start
server.listen(config.port, () => {
  console.log(`
╔══════════════════════════════════════╗
║          ALREADY API Server          ║
║                                      ║
║   HTTP:  http://localhost:${config.port}      ║
║   WS:    ws://localhost:${config.port}/ws     ║
║                                      ║
║   Mode: ${config.isDev ? 'Development' : 'Production'}               ║
╚══════════════════════════════════════╝
  `);
});
