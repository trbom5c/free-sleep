import express, { Request, Response } from 'express';
import { getActiveFaults } from '../../jobs/healthFaults.js';

const router = express.Router();

router.get('/faults', (_req: Request, res: Response) => {
  res.json(getActiveFaults());
});

export default router;
