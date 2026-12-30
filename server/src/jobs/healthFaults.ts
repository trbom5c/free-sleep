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
