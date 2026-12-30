import schedule from 'node-schedule';
import moment from 'moment-timezone';
import settingsDB from '../db/settings.js';
import schedulesDB from '../db/schedules.js';
import { getPresenceData } from '../routes/metrics/presence.js';
import { updateDeviceStatus } from '../routes/deviceStatus/updateDeviceStatus.js';
import { ambientRuleFor } from './ambientCompensation.js';
import { evaluateHealthFaults } from './healthFaults.js';
import { connectFranken } from '../8sleep/frankenServer.js';
import { DeviceStatus } from '../routes/deviceStatus/deviceStatusSchema.js';
import { prisma } from '../db/prisma.js';
import { Side } from '../db/schedulesSchema.js';
import logger from '../logger.js';

type NapSide = 'left' | 'right';
type NapState = {
  presentSince: number | null; absentSince: number | null; napActivated: boolean;
  lagSince: number | null; boostDate: string | null;
};
const napState: Record<NapSide, NapState> = {
  left: { presentSince: null, absentSince: null, napActivated: false, lagSince: null, boostDate: null },
  right: { presentSince: null, absentSince: null, napActivated: false, lagSince: null, boostDate: null },
};

// Control-quality boost: if the center-zone surface temp lags the target
// by >2°F for 10 min while on, extend duration by 15 min (once per night).
async function controlQualityBoost(side: NapSide, deviceStatus: DeviceStatus) {
  const state = napState[side];
  const sideStatus = deviceStatus?.[side];
  if (!sideStatus?.isOn) { state.lagSince = null; return; }
  const latest = await prisma.bed_temps.findFirst({ orderBy: { timestamp: 'desc' } }).catch(() => null);
  const centerC = side === 'left' ? latest?.left_cen : latest?.right_cen;
  if (centerC == null || sideStatus.targetTemperatureF == null) { state.lagSince = null; return; }
  const centerF = centerC * 9 / 5 + 32;
  const lag = Math.abs(centerF - sideStatus.targetTemperatureF);
  const today = moment.tz(settingsDB.data.timeZone || 'UTC').format('YYYY-MM-DD');
  if (lag <= 2) { state.lagSince = null; return; }
  state.lagSince ??= Date.now();
  if (Date.now() - state.lagSince >= 10 * 60 * 1000 && state.boostDate !== today) {
    const extended = Math.round((sideStatus.secondsRemaining ?? 0) + 900);
    logger.info(`Control-quality boost ${side}: center ${centerF.toFixed(1)}F vs target ${sideStatus.targetTemperatureF}F — extending by 15 min`);
    await updateDeviceStatus({ [side]: { secondsRemaining: extended } });
    state.boostDate = today;
    state.lagSince = null;
  }
}

/** Is `now` inside the side's scheduled power window (today's schedule)? */
function inScheduledWindow(side: NapSide, now: moment.Moment): boolean {
  const day = now.format('dddd').toLowerCase() as keyof typeof schedulesDB.data.left;
  const power = schedulesDB.data?.[side]?.[day]?.power;
  if (!power?.enabled) return false;
  const [onH, onM] = power.on.split(':').map(Number);
  const [offH, offM] = power.off.split(':').map(Number);
  const on = now.clone().hour(onH).minute(onM).second(0);
  const off = now.clone().hour(offH).minute(offM).second(0);
  if (off.isSameOrBefore(on)) off.add(1, 'day');
  const probe = now.isBefore(on) && now.isAfter(on.clone().subtract(12, 'hours')) ? now.clone().add(1, 'day') : now;
  return probe.isSameOrAfter(on) && probe.isBefore(off);
}

async function tick() {
  try {
    await settingsDB.read();
    await schedulesDB.read();
    const deviceStatus = await connectFranken().then((franken) => franken.getDeviceStatus()).catch(() => null);
    const now = moment.tz(settingsDB.data.timeZone || 'UTC');

    for (const side of ['left', 'right'] as NapSide[]) {
      const nap = settingsDB.data[side]?.napMode;
      const state = napState[side];
      if (!nap?.enabled || settingsDB.data[side]?.awayMode) {
        state.napActivated = false;
        continue;
      }
      const present = Boolean(getPresenceData()[side]?.present);

      if (present) {
        state.absentSince = null;
        state.presentSince ??= Date.now();
      } else {
        state.presentSince = null;
        state.absentSince ??= Date.now();
      }

      const isOn = deviceStatus?.[side]?.isOn ?? false;

      // Activate: sustained presence outside the scheduled window.
      if (present && !isOn && !inScheduledWindow(side, now)
        && state.presentSince && Date.now() - state.presentSince >= nap.activateAfterSec * 1000) {
        logger.info(`Nap mode: activating ${side} at ${nap.temperatureF}F`);
        await updateDeviceStatus({ [side]: { isOn: true, targetTemperatureF: nap.temperatureF } });
        state.napActivated = true;
      }

      // Ambient preheat: if a compensation rule matches with a preheat
      // window and scheduled power-on is within it, start early.
      if (!isOn && !inScheduledWindow(side, now)) {
        const day = now.format('dddd').toLowerCase() as keyof typeof schedulesDB.data.left;
        const power = schedulesDB.data?.[side]?.[day]?.power;
        const match = await ambientRuleFor(side);
        if (power?.enabled && match && match.rule.preheatMinutes > 0) {
          const [onH, onM] = power.on.split(':').map(Number);
          const onAt = now.clone().hour(onH).minute(onM).second(0);
          if (now.isBefore(onAt) && onAt.diff(now, 'minutes') <= match.rule.preheatMinutes) {
            logger.info(`Ambient preheat ${side}: drift ${match.drift.toFixed(1)}F, rule shift ${match.rule.shiftF}`);
            await updateDeviceStatus({
              [side]: {
                isOn: true,
                targetTemperatureF: Math.max(55, Math.min(110, power.onTemperature + match.rule.shiftF)),
              },
            });
          }
        }
      }

      // Deactivate: only nap-activated power, after sustained absence.
      if (state.napActivated && isOn && !present
        && state.absentSince && Date.now() - state.absentSince >= nap.deactivateAfterSec * 1000) {
        logger.info(`Nap mode: deactivating ${side}`);
        await updateDeviceStatus({ [side]: { isOn: false } });
        state.napActivated = false;
      }
    }

    if (deviceStatus) {
      for (const side of ['left', 'right'] as NapSide[]) {
        await controlQualityBoost(side, deviceStatus).catch((err) => logger.error('Control-quality boost failed', err));
      }
    }

    await evaluateHealthFaults().catch((err) => logger.error('Fault evaluation failed', err));

    // Water-low auto-prime: a float-switch reports "false" when the tank
    // is low; prime to refill instead of just notifying.
    if (deviceStatus?.waterLevel === 'false' && !deviceStatus.isPriming) {
      logger.info('Water level low — auto-priming');
      await updateDeviceStatus({ isPriming: true }).catch((err) => logger.error('Auto-prime failed', err));
    }
  } catch (error) {
    logger.error('Nap watcher tick failed', error);
  }
}

/** Poll presence every 30s and auto power on/off for naps. */
export function scheduleNapWatcher() {
  schedule.scheduleJob('nap-watcher', { start: new Date(), rule: '*/30 * * * * *' }, tick);
  logger.info('Nap watcher scheduled (30s interval)');
}
