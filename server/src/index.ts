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
