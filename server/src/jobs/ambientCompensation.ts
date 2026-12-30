import moment from 'moment-timezone';
import { prisma } from '../db/prisma.js';
import settingsDB from '../db/settings.js';
import { Side } from '../db/schedulesSchema.js';
import logger from '../logger.js';

// Evening baseline (ambient °F) per side, captured at the first
// temperature adjustment of the night; reset when the date rolls over.
const baseline: Partial<Record<Side, { date: string; ambF: number }>> = {};

/** °F shift to apply to a scheduled target, or 0 when disabled/within band. */
export async function ambientShiftF(side: Side): Promise<number> {
  try {
    await settingsDB.read();
    const comp = settingsDB.data[side]?.ambientCompensation;
    if (!comp?.enabled) return 0;

    const latest = await prisma.ambient_temps.findFirst({ orderBy: { timestamp: 'desc' } });
    if (!latest?.amb) return 0;
    const ambF = latest.amb * 9 / 5 + 32;
    const today = moment.tz(settingsDB.data.timeZone || 'UTC').format('YYYY-MM-DD');

    if (!baseline[side] || baseline[side]!.date !== today) {
      baseline[side] = { date: today, ambF };
      return 0;
    }

    const drift = ambF - baseline[side]!.ambF;
    if (Math.abs(drift) < comp.thresholdF) return 0;
    // Warmer room -> cooler target (and vice versa), half the drift, clamped.
    return Math.max(-comp.maxShiftF, Math.min(comp.maxShiftF, -Math.round(drift * 0.5)));
  } catch (error) {
    logger.error('Ambient compensation lookup failed', error);
    return 0;
  }
}
