import { Router } from 'express';
import { z } from 'zod';
import { allow } from '../middleware/allow.js';
import { readInput } from '../services/readInput.js';
import { machineUse, makeReport } from '../services/report.js';

const daysError = 'Choose between 1 and 365 days';
const daysInput = z.object({
  days: z.coerce.number({ error: daysError }).int({ error: daysError })
    .min(1, { error: daysError }).max(365, { error: daysError }).default(30),
});
const periodInput = z.object({ period: z.enum(['today', 'week', 'season'], { error: 'Wrong period' }).default('season') });

export function reportRoutes(pool) {
  const router = Router();

  router.get('/insights', allow('owner', 'staff'), async (req, res) => {
    res.json(await machineUse(pool, readInput(daysInput, req.query).days));
  });

  router.get('/dashboard', allow('owner'), async (req, res) => {
    res.json(await makeReport(pool, readInput(periodInput, req.query).period));
  });

  return router;
}
