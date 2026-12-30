import { prisma } from '../db/prisma.js';
import settingsDB from '../db/settings.js';
import { connectFranken } from '../8sleep/frankenServer.js';
import logger from '../logger.js';

export type Fault = {
  id: string;
  side: 'left' | 'right' | 'both';
  message: string;
  since: string; // ISO timestamp when first detected
  detail: string;
};

const activeFaults = new Map<string, Fault>();
const firstSeen = new Map<string, number>();

function raise(id: string, fault: Omit<Fault, 'since'>) {
  if (!activeFaults.has(id)) {
    firstSeen.set(id, Date.now());
    activeFaults.set(id, { ...fault, since: new Date().toISOString() });
    logger.warn(`Health fault: ${fault.message} (${fault.detail})`);
  }
}

function clear(id: string) {
  if (activeFaults.delete(id)) firstSeen.delete(id);
}

function sustained(id: string, condition: boolean, minutes: number): boolean {
  if (!condition) { firstSeen.delete(id); return false; }
  firstSeen.set(id, firstSeen.get(id) ?? Date.now());
  return Date.now() - (firstSeen.get(id) ?? Date.now()) >= minutes * 60 * 1000;
}

/** Evaluate the latest health/device readings; called from the nap watcher. */
export async function evaluateHealthFaults(): Promise<Fault[]> {
  try {
    await settingsDB.read();
    const health = await prisma.health_temps.findFirst({ orderBy: { timestamp: 'desc' } });
    const deviceStatus = await connectFranken().then((f) => f.getDeviceStatus()).catch(() => null);
    if (!health || !deviceStatus) return [...activeFaults.values()];

    for (const side of ['left', 'right'] as const) {
      const pumpV = health[`${side}_pump_voltage` as keyof typeof health] as number | null;
      const pumpA = health[`${side}_pump_current` as keyof typeof health] as number | null;
      const flow = health[`${side}_flowrate` as keyof typeof health] as number | null;
      const pumpOn = (pumpV ?? 0) > 1 || (pumpA ?? 0) > 0.1;
      const noFlow = flow == null || flow < 0.1;
      const id = `pump-no-flow-${side}`;
      if (pumpOn && sustained(id, noFlow, 3)) {
        raise(id, { id, side, message: `Pump on, no flow (${side})`, detail: `voltage ${pumpV}V, current ${pumpA}A, flowrate ${flow}` });
      } else clear(id);

      const sideStatus = deviceStatus[side];
      const tec = health[`${side}_tec_current` as keyof typeof health] as number | null;
      const coolingLag = sideStatus?.isOn && sideStatus.targetTemperatureF < sideStatus.currentTemperatureF;
      const tecId = `tec-no-response-${side}`;
      if (coolingLag && sustained(tecId, tec == null || tec <= 0, 5)) {
        raise(tecId, { id: tecId, side, message: `TEC not responding (${side})`, detail: `current ${tec}, target ${sideStatus.targetTemperatureF}F, current ${sideStatus.currentTemperatureF}F` });
      } else clear(tecId);
    }

    const anyOn = deviceStatus.left?.isOn || deviceStatus.right?.isOn;
    const cooling = (deviceStatus.left?.isOn && deviceStatus.left.targetTemperatureF < deviceStatus.left.currentTemperatureF)
      || (deviceStatus.right?.isOn && deviceStatus.right.targetTemperatureF < deviceStatus.right.currentTemperatureF);
    const fansIdle = (health.fan_top_rpm ?? 0) === 0 && (health.fan_bottom_rpm ?? 0) === 0;
    const fanId = 'fans-idle-cooling';
    if (anyOn && cooling && sustained(fanId, fansIdle, 3)) {
      raise(fanId, { id: fanId, side: 'both', message: 'Fans idle while cooling', detail: `top ${health.fan_top_rpm} rpm, bottom ${health.fan_bottom_rpm} rpm` });
    } else clear(fanId);

    const waterId = 'priming-low-water';
    if (deviceStatus.isPriming && deviceStatus.waterLevel === 'false' && sustained(waterId, true, 5)) {
      raise(waterId, { id: waterId, side: 'both', message: 'Priming with low water', detail: 'waterLevel false during prime' });
    } else clear(waterId);

    // Telemetry gap: cover on but no fresh health/bedtemp rows for 10 min.
    const staleId = 'telemetry-stale';
    const bedLatest = await prisma.bed_temps.findFirst({ orderBy: { timestamp: 'desc' } }).catch(() => null);
    const newest = Math.max(health?.timestamp ?? 0, bedLatest?.timestamp ?? 0);
    const telemetryAgeMin = (Date.now() / 1000 - newest) / 60;
    if (anyOn && sustained(staleId, telemetryAgeMin > 10, 0)) {
      raise(staleId, { id: staleId, side: 'both', message: 'Telemetry stale', detail: `last health/bedtemp row ${telemetryAgeMin.toFixed(0)} min ago` });
    } else clear(staleId);

    // Wi-Fi weak: strength below 40 for 5 min.
    const wifiId = 'wifi-weak';
    if (sustained(wifiId, (deviceStatus.wifiStrength ?? 100) < 40, 5)) {
      raise(wifiId, { id: wifiId, side: 'both', message: 'Wi-Fi signal weak', detail: `strength ${deviceStatus.wifiStrength}` });
    } else clear(wifiId);

    // Temperature far from target for 10 min while on.
    for (const side of ['left', 'right'] as const) {
      const st = deviceStatus[side];
      const runId = `temp-runaway-${side}`;
      if (st?.isOn && sustained(runId, Math.abs(st.currentTemperatureF - st.targetTemperatureF) > 8, 10)) {
        raise(runId, { id: runId, side, message: `Temperature far from target (${side})`, detail: `current ${st.currentTemperatureF}F vs target ${st.targetTemperatureF}F` });
      } else clear(runId);
    }

    // Alarm stuck vibrating >10 min.
    for (const side of ['left', 'right'] as const) {
      const id = `alarm-stuck-${side}`;
      if (sustained(id, Boolean(deviceStatus[side]?.isAlarmVibrating), 10)) {
        raise(id, { id, side, message: `Alarm stuck vibrating (${side})`, detail: 'isAlarmVibrating for >10 min' });
      } else clear(id);
    }

    // TEC current spike.
    for (const side of ['left', 'right'] as const) {
      const tec = health[`${side}_tec_current` as keyof typeof health] as number | null;
      const id = `tec-spike-${side}`;
      if (sustained(id, tec != null && tec > 5, 1)) {
        raise(id, { id, side, message: `TEC current spike (${side})`, detail: `${tec}A` });
      } else clear(id);
    }

    // Zone disagreement: outer vs center spread >10°F sustained 10 min.
    if (bedLatest) {
      for (const side of ['left', 'right'] as const) {
        const outer = bedLatest[`${side}_out` as keyof typeof bedLatest] as number | null;
        const cen = bedLatest[`${side}_cen` as keyof typeof bedLatest] as number | null;
        const id = `zone-disagree-${side}`;
        if (outer != null && cen != null && sustained(id, Math.abs(outer - cen) > 5.5, 10)) {
          raise(id, { id, side, message: `Mattress zone disagreement (${side})`, detail: `outer ${outer}°C vs center ${cen}°C` });
        } else clear(id);
      }
    }

    // Vitals stalled: presence but no vitals rows for 15 min.
    const vitalsLatest = await prisma.vitals.findFirst({ orderBy: { timestamp: 'desc' } }).catch(() => null);
    const vitalsId = 'vitals-stalled';
    const vitalsAgeMin = vitalsLatest ? (Date.now() / 1000 - vitalsLatest.timestamp) / 60 : Infinity;
    if (sustained(vitalsId, vitalsAgeMin > 15, 0)) {
      raise(vitalsId, { id: vitalsId, side: 'both', message: 'Vitals stalled', detail: `last vitals row ${Number.isFinite(vitalsAgeMin) ? vitalsAgeMin.toFixed(0) : 'never'} min ago` });
    } else clear(vitalsId);
  } catch (error) {
    logger.error('Health fault evaluation failed', error);
  }
  return [...activeFaults.values()];
}

export function getActiveFaults(): Fault[] {
  return [...activeFaults.values()];
}

export function healthFaultSummary(): string {
  return activeFaults.size ? `${activeFaults.size} active fault(s)` : 'none';
}
