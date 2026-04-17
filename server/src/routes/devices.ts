/**
 * Device registry + handoff REST endpoints.
 * Mount at /api/devices.
 */

import { Router } from 'express';
import { deviceRegistry, DeviceKind, Capability } from '../services/orchestration/deviceRegistry';
import { handoff } from '../services/orchestration/handoff';
import { sessions } from '../services/orchestration/session';

const router = Router();

router.post('/register', (req, res) => {
  try {
    const { userId, kind, name, capabilities, metadata } = req.body as {
      userId: string;
      kind: DeviceKind;
      name: string;
      capabilities: Capability[];
      metadata?: Record<string, unknown>;
    };

    if (!userId || !kind || !name) {
      return res.status(400).json({ error: 'Missing userId/kind/name' });
    }

    const registration = deviceRegistry.register({
      userId,
      kind,
      name,
      capabilities: new Set(capabilities ?? []),
      metadata: metadata ?? {},
    });

    res.status(201).json({
      id: registration.id,
      sessionToken: registration.sessionToken,
      registeredAt: new Date(registration.lastSeenAt).toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

router.post('/:id/heartbeat', (req, res) => {
  const { token } = req.body as { token: string };
  const ok = deviceRegistry.heartbeat(req.params.id, token);
  if (!ok) return res.status(401).json({ error: 'Invalid device or token' });
  res.json({ ok: true });
});

router.delete('/:id', (req, res) => {
  deviceRegistry.unregister(req.params.id);
  res.json({ ok: true });
});

router.get('/', (req, res) => {
  const userId = (req.query.userId as string) || 'demo-user';
  res.json({ devices: deviceRegistry.listForUser(userId) });
});

router.get('/:userId/session', (req, res) => {
  const session = sessions.get(req.params.userId);
  if (!session) return res.status(404).json({ error: 'No active session' });
  res.json(session);
});

router.post('/handoff', async (req, res) => {
  try {
    const result = await handoff.execute(req.body);
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

router.post('/handoff/auto', async (req, res) => {
  try {
    const { userId, reason, preference } = req.body as {
      userId: string;
      reason: Parameters<typeof handoff.autoHandoff>[1];
      preference?: DeviceKind[];
    };
    const result = await handoff.autoHandoff(userId, reason, preference ?? []);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

export default router;
