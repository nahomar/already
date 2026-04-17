import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { processSignal, SignalInput } from '../services/ai/pipeline';
import { startMockSignals, stopMockSignals } from '../services/integrations/mock';

const router = Router();

// POST /api/signals — ingest a new signal
router.post('/', async (req, res) => {
  try {
    const { sourceType, signalType, categoryId, payload } = req.body;

    if (!sourceType || !signalType || !categoryId || !payload) {
      return res.status(400).json({ error: 'Missing required fields: sourceType, signalType, categoryId, payload' });
    }

    const signal: SignalInput = {
      id: uuidv4(),
      userId: 'demo-user', // In production, extract from auth
      sourceType,
      signalType,
      categoryId,
      payload,
    };

    // Process asynchronously
    processSignal(signal).catch(err =>
      console.error('Signal processing failed:', err)
    );

    res.status(202).json({ signalId: signal.id, status: 'processing' });
  } catch (err) {
    console.error('Error ingesting signal:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/signals/demo — start demo mode with mock signals
router.post('/demo', (req, res) => {
  const delay = req.body.delayMs || 8000;
  startMockSignals('demo-user', delay);
  res.json({ status: 'demo_started', message: 'Mock signals will be generated' });
});

// DELETE /api/signals/demo — stop demo mode
router.delete('/demo', (req, res) => {
  stopMockSignals();
  res.json({ status: 'demo_stopped' });
});

export default router;
