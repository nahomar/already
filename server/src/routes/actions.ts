import { Router } from 'express';
import { pipelineEvents } from '../services/ai/pipeline';

const router = Router();

// In-memory action store (in production, use PostgreSQL)
const actions = new Map<string, any>();

// Listen for actions from pipeline
pipelineEvents.on('action.created', (data) => {
  actions.set(data.action.id, data.action);
});

// GET /api/actions — list actions
router.get('/', (req, res) => {
  const { zone, status } = req.query;
  let result = Array.from(actions.values());

  if (zone) result = result.filter(a => a.zone === zone);
  if (status) result = result.filter(a => a.status === status);

  result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  res.json({ actions: result });
});

// POST /api/actions/:id/approve
router.post('/:id/approve', (req, res) => {
  const action = actions.get(req.params.id);
  if (!action) return res.status(404).json({ error: 'Action not found' });

  action.status = 'approved';
  pipelineEvents.emit('action.executed', {
    type: 'action.executed',
    actionId: action.id,
    result: 'approved',
    userId: action.userId,
  });

  res.json({ action });
});

// POST /api/actions/:id/dismiss
router.post('/:id/dismiss', (req, res) => {
  const action = actions.get(req.params.id);
  if (!action) return res.status(404).json({ error: 'Action not found' });

  action.status = 'dismissed';
  res.json({ action });
});

export default router;
