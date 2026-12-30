import schedule from 'node-schedule';
import cbor from 'cbor';
import moment from 'moment-timezone';

import logger from '../logger.js';
import memoryDB from '../db/memoryDB.js';
import serverStatus from '../serverStatus.js';
import schedulesDB from '../db/schedules.js';
import settingsDB from '../db/settings.js';
import { AlarmJob, DailySchedule, DayOfWeek, Side } from '../db/schedulesSchema.js';
import { executeFunction } from '../8sleep/deviceApi.js';
import { getDayIndexForSchedule, logJob } from './utils.js';
import { connectFranken } from '../8sleep/frankenServer.js';
import { Settings } from '../db/settingsSchema.js';


async function fireAlarm(intensity: number, durationSec: number, vibrationPattern: AlarmJob['vibrationPattern'], side: Side) {
  const currentTime = moment.tz(settingsDB.data.timeZone);
  const alarmPayload = {
    pl: intensity,
    du: Math.max(10, durationSec),
    pi: vibrationPattern,
    tt: currentTime.unix(),
  };
  const hexPayload = cbor.encode(alarmPayload).toString('hex');
  const command = side === 'left' ? 'ALARM_LEFT' : 'ALARM_RIGHT';
  logger.debug(`Executing alarm... ${JSON.stringify(alarmPayload)}`);
  await executeFunction(command, hexPayload);
}

export const executeAlarm = async ({ vibrationIntensity, vibrationStartIntensity, vibrationEndIntensity, duration, vibrationPattern, side, force=false }: AlarmJob) => {
  try {
    const min10Duration = Math.max(10, duration);
    // Exit is side is in away mode
    await settingsDB.read();
    if (settingsDB.data[side].awayMode && !force) {
      if (settingsDB.data[side].awayMode) {
        logger.debug('Not executing alarm, this side is in away mode!');
        return;
      }
    }

    // Exit if side is off
    const franken = await connectFranken();
    const resp = await franken.getDeviceStatus();
    if (!resp[side].isOn && !force) {
      logger.debug('Not executing alarm, side is off!');
      return;
    }

    // Vibration ramp: step from start to end intensity over the duration,
    // re-issuing the alarm command every ~15s. Falls back to one shot.
    const hasRamp = vibrationStartIntensity != null && vibrationEndIntensity != null
      && vibrationStartIntensity !== vibrationEndIntensity;
    if (hasRamp) {
      const steps = Math.max(3, Math.round(min10Duration / 15));
      for (let i = 0; i < steps; i++) {
        const frac = i / (steps - 1);
        const intensity = Math.round(vibrationStartIntensity + frac * (vibrationEndIntensity - vibrationStartIntensity));
        const remaining = Math.max(10, min10Duration - i * Math.round(min10Duration / steps));
        await fireAlarm(intensity, remaining, vibrationPattern, side);
        if (i < steps - 1) {
          await new Promise((resolve) => setTimeout(resolve, Math.round(min10Duration / steps) * 1000));
        }
      }
    } else {
      await fireAlarm(vibrationIntensity, min10Duration, vibrationPattern, side);
    }
    await memoryDB.read();
    memoryDB.data[side].isAlarmVibrating = true;
    await memoryDB.write();

    setTimeout(
      async () => {
        logger.debug('');
        await memoryDB.read();
        memoryDB.data[side].isAlarmVibrating = false;
        await memoryDB.write();
      },
      min10Duration * 1_000
    );
    serverStatus.status.alarmSchedule.status = 'healthy';
    serverStatus.status.alarmSchedule.message = '';
  } catch (error: unknown) {
    serverStatus.status.alarmSchedule.status = 'failed';
    const message = error instanceof Error ? error.message : String(error);
    serverStatus.status.alarmSchedule.message = message;
    logger.error(error);
  }
};


/**
 * Next occurrence of HH:mm in tz (today or tomorrow depending on 'now').
 * If the HH:mm is already passed for 'now', schedule for tomorrow.
 */
function nextOccurrenceHhMm(tz: string, hhmm: string) {
  const now = moment.tz(tz);
  const [h, m] = hhmm.split(':').map(Number);

  const candidate = now.clone().hour(h).minute(m).second(0).millisecond(0);
  if (candidate.isSameOrBefore(now)) {
    candidate.add(1, 'day');
  }

  return candidate;
}

export function scheduleAlarmOverride(settingsData: Settings, side: Side) {
  const alarmOverride = settingsData[side]?.scheduleOverrides?.alarm;
  if (!alarmOverride || alarmOverride.disabled) return null;
  if (!alarmOverride.timeOverride || !alarmOverride.expiresAt) return null;

  const now = moment.tz(settingsData.timeZone);
  const expiresAt = moment.tz(alarmOverride.expiresAt, settingsData.timeZone);
  if (!expiresAt.isAfter(now)) return null;
  const next = nextOccurrenceHhMm(settingsData.timeZone, alarmOverride.timeOverride);
  logger.debug(`Alarm override is set! Scheduling alarm for ${next.format()}`);

  schedule.scheduleJob(`${side}-alarm-override-${alarmOverride.timeOverride}`, next.toDate(), async () => {
    const dayKey = next.tz(settingsData.timeZone).format('dddd').toLowerCase() as DayOfWeek;
    const daySchedule = schedulesDB.data?.[side]?.[dayKey];

    const { vibrationIntensity, vibrationStartIntensity, vibrationEndIntensity, duration, vibrationPattern } = daySchedule?.alarm ?? {
      vibrationIntensity: 100,
      duration: 60,
      vibrationPattern: 'rise',
    };

    await executeAlarm({
      side,
      vibrationIntensity,
      vibrationStartIntensity,
      vibrationEndIntensity,
      duration,
      vibrationPattern,
    });
  });
}


export const scheduleAlarm = (settingsData: Settings, side: Side, day: DayOfWeek, dailySchedule: DailySchedule) => {
  if (!dailySchedule.power.enabled) return;
  if (!dailySchedule.alarm.enabled) return;
  if (settingsData[side].awayMode) return;
  if (settingsData.timeZone === null) return;

  const alarmRule = new schedule.RecurrenceRule();

  const dayIndex = getDayIndexForSchedule(day, dailySchedule.alarm.time, dailySchedule.power.on);
  alarmRule.dayOfWeek = dayIndex;

  const { time } = dailySchedule.alarm;
  const [alarmHour, alarmMinute] = time.split(':').map(Number);
  alarmRule.hour = alarmHour;
  alarmRule.minute = alarmMinute;
  alarmRule.tz = settingsData.timeZone;

  logJob('Scheduling alarm job', side, day, dayIndex, time);

  schedule.scheduleJob(`${side}-${day}-${time}-alarm`, alarmRule, async () => {
    try {
      logJob('Executing alarm job', side, day, dayIndex, time);
      await settingsDB.read();

      if (settingsDB.data[side].scheduleOverrides.alarm.expiresAt) {
        const expiresAt = moment(settingsDB.data[side].scheduleOverrides.alarm.expiresAt);
        const now = moment();
        if (expiresAt.isAfter(now)) {
          logJob(`Detected alarm override! Skipping alarm! Override expires at: ${expiresAt.format()}`, side, day, dayIndex, time);
          return;
        }
      }

      await executeAlarm({
        side,
        vibrationIntensity: dailySchedule.alarm.vibrationIntensity,
        vibrationStartIntensity: dailySchedule.alarm.vibrationStartIntensity,
        vibrationEndIntensity: dailySchedule.alarm.vibrationEndIntensity,
        duration: dailySchedule.alarm.duration,
        vibrationPattern: dailySchedule.alarm.vibrationPattern,
      });
    } catch (error: unknown) {
      serverStatus.status.alarmSchedule.status = 'failed';
      const message = error instanceof Error ? error.message : String(error);
      serverStatus.status.alarmSchedule.message = message;
      logger.error(error);
    }
  });
};

