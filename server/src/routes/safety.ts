/**
 * Dead-man switch + safety endpoints.
 * Mount at /api/safety.
 */

import { Router } from 'express';
import { deadManSwitch, DeadManConfig } from '../services/safety/deadManSwitch';

const router = Router();

router.post('/deadman/enroll', (req, res) => {
  const config = req.body as DeadManConfig;
  if (!config.userId) return res.status(400).json({ error: 'userId required' });
  deadManSwitch.enroll(config);
  res.json({ enrolled: true, userId: config.userId });
});

router.delete('/deadman/:userId', (req, res) => {
  deadManSwitch.unenroll(req.params.userId);
  res.json({ removed: true });
});

router.post('/touch', (req, res) => {
  const { userId, location } = req.body as { userId: string; location?: { lat: number; lng: number } };
  if (!userId) return res.status(400).json({ error: 'userId required' });
  deadManSwitch.touch(userId, location);
  res.json({ touched: true });
});

router.get('/deadman/:userId', (req, res) => {
  res.json(deadManSwitch.getStatus(req.params.userId));
});

export default router;
