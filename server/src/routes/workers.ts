/**
 * Worker diagnostic + manual-run endpoints.
 * Mount at /api/workers.
 */

import { Router } from 'express';
import { listJobs, runJob } from '../workers';

const router = Router();

router.get('/', (_req, res) => {
  res.json({ jobs: listJobs() });
});

router.post('/:name/run', async (req, res) => {
  try {
    await runJob(req.params.name);
    res.json({ success: true, name: req.params.name });
  } catch (err: any) {
    res.status(404).json({ error: err?.message });
  }
});

export default router;
