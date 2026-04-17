/**
 * Long-running research mission endpoints.
 * Mount at /api/missions.
 */

import { Router } from 'express';
import { longRunningAgent } from '../services/ai/longRunningAgent';

const router = Router();

router.post('/', async (req, res) => {
  try {
    const mission = await longRunningAgent.createMission(req.body);
    res.status(201).json(mission);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

router.get('/', (req, res) => {
  const userId = (req.query.userId as string) || 'demo-user';
  res.json({ missions: longRunningAgent.listMissions(userId) });
});

router.get('/:id', (req, res) => {
  const mission = longRunningAgent.getMission(req.params.id);
  if (!mission) return res.status(404).json({ error: 'Not found' });
  res.json(mission);
});

router.post('/:id/cancel', async (req, res) => {
  const ok = await longRunningAgent.cancel(req.params.id);
  res.json({ ok });
});

router.post('/:id/pause', async (req, res) => {
  const ok = await longRunningAgent.pause(req.params.id);
  res.json({ ok });
});

router.post('/:id/resume', async (req, res) => {
  const ok = await longRunningAgent.resume(req.params.id);
  res.json({ ok });
});

export default router;
