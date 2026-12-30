import express, { Request, Response } from 'express';
import moment from 'moment-timezone';
import { prisma } from '../../db/prisma.js';

const router = express.Router();

interface AmbientQuery {
  startTime?: string;
  endTime?: string;
  limit?: string;
}

// Latest ambient/thermal reading (for the live pane).
router.get('/ambient/latest', async (_req: Request, res: Response) => {
  const row = await prisma.ambient_temps.findFirst({ orderBy: { timestamp: 'desc' } });
  res.json(row ?? null);
});

// Range query (ISO startTime/endTime like /vitals).
router.get('/ambient', async (req: Request<object, object, object, AmbientQuery>, res: Response) => {
  const { startTime, endTime } = req.query;
  const limit = Math.min(Number(req.query.limit) || 1000, 5000);
  const rows = await prisma.ambient_temps.findMany({
    where: {
      ...(startTime ? { timestamp: { gte: moment(startTime).unix() } } : {}),
      ...(endTime ? { timestamp: { lte: moment(endTime).unix() } } : {}),
    },
    orderBy: { timestamp: 'desc' },
    take: limit,
  });
  res.json(rows.reverse());
});

export default router;
