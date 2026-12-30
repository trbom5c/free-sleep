import express, { Request, Response } from 'express';
import moment from 'moment-timezone';
import { prisma } from '../../db/prisma.js';

const router = express.Router();

interface BedTempQuery {
  startTime?: string;
  endTime?: string;
  limit?: string;
}

router.get('/bedtemps/latest', async (_req: Request, res: Response) => {
  const row = await prisma.bed_temps.findFirst({ orderBy: { timestamp: 'desc' } });
  res.json(row ?? null);
});

router.get('/bedtemps', async (req: Request<object, object, object, BedTempQuery>, res: Response) => {
  const { startTime, endTime } = req.query;
  const limit = Math.min(Number(req.query.limit) || 1000, 5000);
  const rows = await prisma.bed_temps.findMany({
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
