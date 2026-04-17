/**
 * Person graph routes.
 * Mount at /api/persons.
 */

import { Router } from 'express';
import { personGraph } from '../services/ai/personGraph';

const router = Router();

router.get('/', async (req, res) => {
  const userId = (req.query.userId as string) || 'demo-user';
  const list = await personGraph.list(userId);
  res.json({ persons: list });
});

router.get('/upcoming-dates', async (req, res) => {
  const userId = (req.query.userId as string) || 'demo-user';
  const within = parseInt((req.query.withinDays as string) || '30', 10);
  const upcoming = await personGraph.upcomingDates(userId, within);
  res.json({ upcoming });
});

router.post('/', async (req, res) => {
  try {
    const userId = req.body.userId || 'demo-user';
    const person = await personGraph.upsert(userId, req.body);
    res.status(201).json(person);
  } catch (err: any) {
    res.status(400).json({ error: err?.message });
  }
});

router.get('/:id', async (req, res) => {
  const userId = (req.query.userId as string) || 'demo-user';
  const person = await personGraph.find(userId, req.params.id);
  if (!person) return res.status(404).json({ error: 'Not found' });
  res.json(person);
});

router.delete('/:id', async (req, res) => {
  const userId = (req.query.userId as string) || 'demo-user';
  const removed = await personGraph.remove(userId, req.params.id);
  res.json({ removed });
});

router.post('/:id/interaction', async (req, res) => {
  const userId = req.body.userId || 'demo-user';
  const medium = req.body.medium || 'mention';
  const person = await personGraph.recordInteraction(userId, req.params.id, medium);
  if (!person) return res.status(404).json({ error: 'Not found' });
  res.json(person);
});

export default router;
