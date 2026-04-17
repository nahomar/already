/**
 * Autonomous call routes.
 * Mount at /api/calls.
 */

import { Router } from 'express';
import { callAgent, buildNegotiationMission, CallMission } from '../services/integrations/vapi';

const router = Router();

router.post('/negotiate', (req, res) => {
  try {
    const mission = buildNegotiationMission(req.body);
    res.status(201).json(mission);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

router.post('/', (req, res) => {
  try {
    const mission = callAgent.createMission(req.body as Omit<CallMission, 'id' | 'status' | 'createdAt'>);
    res.status(201).json(mission);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

router.get('/', (req, res) => {
  const userId = (req.query.userId as string) || 'demo-user';
  res.json({ missions: callAgent.listMissions(userId) });
});

router.get('/:id', (req, res) => {
  const mission = callAgent.getMission(req.params.id);
  if (!mission) return res.status(404).json({ error: 'Not found' });
  res.json(mission);
});

router.post('/:id/approve', async (req, res) => {
  try {
    const mission = await callAgent.approve(req.params.id);
    res.json(mission);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

router.post('/:id/cancel', async (req, res) => {
  try {
    const mission = await callAgent.cancel(req.params.id);
    res.json(mission);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

export default router;
