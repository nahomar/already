import WebSocket from 'ws';
import { pipelineEvents } from '../services/ai/pipeline';

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
}

const clients = new Map<string, ConnectedClient>();

export function setupWebSocket(wss: WebSocket.Server) {
  // Listen to pipeline events and broadcast to relevant clients
  const eventTypes = ['signal.new', 'thinking.step', 'action.created', 'action.executed', 'stats.updated'];

  for (const eventType of eventTypes) {
    pipelineEvents.on(eventType, (data: any) => {
      const userId = data.userId;
      // Broadcast to all clients (in production, filter by userId)
      for (const [, client] of clients) {
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.send(JSON.stringify(data));
        }
      }
    });
  }

  wss.on('connection', (ws: WebSocket, req) => {
    const clientId = Math.random().toString(36).substring(7);
    const userId = 'demo-user'; // In production, extract from JWT in URL params

    clients.set(clientId, { ws, userId });
    console.log(`[WS] Client connected: ${clientId}`);

    ws.on('message', (message: string) => {
      try {
        const data = JSON.parse(message.toString());
        console.log(`[WS] Message from ${clientId}:`, data.type);

        // Handle client messages (approve/dismiss actions, etc.)
        if (data.type === 'action.approve') {
          pipelineEvents.emit('action.executed', {
            type: 'action.executed',
            actionId: data.actionId,
            result: 'approved',
            userId,
          });
        } else if (data.type === 'action.dismiss') {
          pipelineEvents.emit('action.executed', {
            type: 'action.executed',
            actionId: data.actionId,
            result: 'dismissed',
            userId,
          });
        }
      } catch (e) {
        console.error('[WS] Invalid message:', e);
      }
    });

    ws.on('close', () => {
      clients.delete(clientId);
      console.log(`[WS] Client disconnected: ${clientId}`);
    });

    ws.on('error', (err) => {
      console.error(`[WS] Error for ${clientId}:`, err.message);
      clients.delete(clientId);
    });

    // Send welcome message
    ws.send(JSON.stringify({
      type: 'connected',
      clientId,
      message: 'Connected to ALREADY',
    }));
  });
}
