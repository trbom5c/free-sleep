import moment from 'moment-timezone';
import { prisma } from '../db/prisma.js';
import settingsDB from '../db/settings.js';
import { Side } from '../db/schedulesSchema.js';
import logger from '../logger.js';

export type AmbientRule = { minDriftF: number; shiftF: number; preheatMinutes: number };

/** First rule (highest minDriftF) whose threshold the drift reaches. */
export function matchAmbientRule(rules: AmbientRule[], drift: number): AmbientRule | null {
  const sorted = [...rules].sort((a, b) => b.minDriftF - a.minDriftF);
  for (const rule of sorted) {
    if (drift >= rule.minDriftF) return rule;
  }
  return null;
}

// Evening baseline (ambient °F) per side, captured at the first
// temperature adjustment of the night; reset when the date rolls over.
const baseline: Partial<Record<Side, { date: string; ambF: number }>> = {};

/** Matching rule for the side's current ambient drift, or null. */
export async function ambientRuleFor(side: Side): Promise<{ rule: AmbientRule; drift: number } | null> {
  try {
    await settingsDB.read();
    const comp = settingsDB.data[side]?.ambientCompensation;
    if (!comp?.enabled) return null;

    const latest = await prisma.ambient_temps.findFirst({ orderBy: { timestamp: 'desc' } });
    if (!latest?.amb) return null;
    const ambF = latest.amb * 9 / 5 + 32;
    const today = moment.tz(settingsDB.data.timeZone || 'UTC').format('YYYY-MM-DD');

    if (!baseline[side] || baseline[side]!.date !== today) {
      baseline[side] = { date: today, ambF };
      return null;
    }
    const drift = ambF - baseline[side]!.ambF;
    const rule = matchAmbientRule(comp.rules, drift);
    return rule ? { rule, drift } : null;
  } catch (error) {
    logger.error('Ambient rule lookup failed', error);
    return null;
  }
}

/** °F shift to apply to a scheduled target, or 0 when disabled/within band. */
export async function ambientShiftF(side: Side): Promise<number> {
  const match = await ambientRuleFor(side);
  return match?.rule.shiftF ?? 0;
}


