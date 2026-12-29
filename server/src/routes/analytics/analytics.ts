import express, { Request, Response } from 'express';
import { prisma } from '../../db/prisma.js';
import { requireAuth } from '../../auth/middleware.js';
import logger from '../../logger.js';

const router = express.Router();

// Analytics reports are produced by the nightly job on ai-server and
// pushed here with the analytics service account (any authenticated role).
router.post('/analytics/report', requireAuth, async (req: Request, res: Response) => {
  const { reportDate, payload } = req.body ?? {};
  if (typeof reportDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(reportDate) ||
      payload === undefined || typeof payload !== 'object') {
    res.status(400).json({ error: { message: 'reportDate (YYYY-MM-DD) and payload object required' } });
    return;
  }
  try {
    const report = await prisma.analytics_reports.upsert({
      where: { reportDate },
      update: { payload: JSON.stringify(payload), generatedAt: new Date() },
      create: { reportDate, payload: JSON.stringify(payload) },
    });
    res.json({ id: report.id, reportDate: report.reportDate });
  } catch (err) {
    logger.error(err);
    res.status(500).json({ error: { message: 'Failed to store analytics report' } });
  }
});

router.get('/analytics/latest', requireAuth, async (_req: Request, res: Response) => {
  const report = await prisma.analytics_reports.findFirst({ orderBy: { reportDate: 'desc' } });
  if (!report) {
    res.json(null);
    return;
  }
  res.json({ reportDate: report.reportDate, generatedAt: report.generatedAt, ...JSON.parse(report.payload) });
});

router.get('/analytics/history', requireAuth, async (req: Request, res: Response) => {
  const limit = Math.min(Number(req.query.limit) || 30, 90);
  const reports = await prisma.analytics_reports.findMany({
    orderBy: { reportDate: 'desc' },
    take: limit,
  });
  res.json(reports.map(r => ({
    reportDate: r.reportDate,
    generatedAt: r.generatedAt,
    ...JSON.parse(r.payload),
  })));
});

export default router;
