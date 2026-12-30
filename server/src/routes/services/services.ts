import * as Sentry from '@sentry/node';

import _ from 'lodash';
import express, { Request, Response } from 'express';
import logger from '../../logger.js';

const router = express.Router();

import servicesDB from '../../db/services.js';
import { ServicesSchema } from '../../db/servicesSchema.js';
import { initSentry } from '../../instrument.js';
import { setupSentryTags } from '../../setupSentryTags.js';
import { requireRole } from '../../auth/middleware.js';

router.get('/services', async (req: Request, res: Response) => {
  await servicesDB.read();
  res.json(servicesDB.data);
});


router.post('/services', async (req: Request, res: Response) => {
  const { body } = req;
  const validationResult = ServicesSchema.deepPartial().safeParse(body);
  if (!validationResult.success) {
    logger.error('Invalid services update:', validationResult.error);
    res.status(400).json({
      error: 'Invalid request data',
      details: validationResult?.error?.errors,
    });
    return;
  }

  if (body?.sentryLogging?.enabled === false) {
    logger.debug('Disabling sentry...');
    void Sentry.close();
  } else if (body?.sentryLogging?.enabled === true) {
    logger.debug('Enabling sentry...');
    initSentry();
    void setupSentryTags();
  }

  await servicesDB.read();
  _.merge(servicesDB.data, body);
  await servicesDB.write();

  res.status(200).json(servicesDB.data);
});

// Owner-only: acknowledge stale health entries (>12h old, failed/not_started)
// by resetting them to not_started so the Status page stops reporting them
// as failures. Fresh failures are left untouched.
router.post('/services/clear-stale', requireRole('owner'), async (_req: Request, res: Response) => {
  await servicesDB.read();
  const cutoff = Date.now() - 12 * 60 * 60 * 1000;
  const cleared: string[] = [];
  for (const [key, job] of Object.entries(servicesDB.data.biometrics.jobs)) {
    const lastRun = job.timestamp ? Date.parse(job.timestamp) : NaN;
    if ((job.status === 'failed' || job.status === 'not_started') && (!Number.isFinite(lastRun) || lastRun < cutoff)) {
      job.status = 'not_started';
      job.message = '';
      job.timestamp = '';
      cleared.push(key);
    }
  }
  await servicesDB.write();
  res.json({ cleared });
});

export default router;
