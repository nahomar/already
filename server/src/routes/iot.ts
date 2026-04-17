/**
 * IoT mesh REST endpoints.
 * Mount at /api/iot.
 */

import { Router } from 'express';
import { iotMesh } from '../services/iot/mesh';
import { matterAdapter } from '../services/iot/matter';
import { homekitAdapter } from '../services/iot/homekit';

const router = Router();

router.get('/devices', async (_req, res) => {
  try {
    const devices = iotMesh.listDevices();
    res.json({ devices });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

router.get('/devices/:id', (req, res) => {
  const device = iotMesh.getDevice(req.params.id);
  if (!device) return res.status(404).json({ error: 'Not found' });
  res.json(device);
});

router.post('/devices/:id/state', async (req, res) => {
  try {
    await iotMesh.setState(req.params.id, req.body);
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

router.post('/scene', async (req, res) => {
  try {
    const { deviceIds, state } = req.body as { deviceIds: string[]; state: Record<string, unknown> };
    await iotMesh.runScene(deviceIds, state);
    res.json({ ok: true });
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

// Matter commissioning
router.post('/matter/commission', async (req, res) => {
  try {
    const { qrPayload } = req.body as { qrPayload: string };
    const result = await matterAdapter.commissionDevice(qrPayload);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

// HomeKit sync (called by iOS app)
router.post('/homekit/sync', (req, res) => {
  try {
    const { userId, accessories } = req.body as {
      userId: string;
      accessories: Parameters<typeof homekitAdapter.syncFromClient>[1];
    };
    homekitAdapter.syncFromClient(userId, accessories);
    res.json({ ok: true, count: accessories.length });
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

// HomeKit command drain (iOS app polls this)
router.get('/homekit/commands/:userId', (req, res) => {
  const commands = homekitAdapter.drainCommands(req.params.userId);
  res.json({ commands });
});

export default router;
