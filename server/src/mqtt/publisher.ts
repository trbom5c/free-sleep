import mqtt from 'mqtt';
import { prisma } from '../db/prisma.js';
import { connectFranken } from '../8sleep/frankenServer.js';
import { getActiveFaults } from '../jobs/healthFaults.js';
import logger from '../logger.js';

// MQTT bridge for Home Assistant. Disabled unless MQTT_URL is set
// (broker on the mail box requires credentials — see pod.cfg / .env.pod).
// Publishes retained state JSON + HA MQTT discovery configs.
const MQTT_URL = process.env.MQTT_URL || '';
const MQTT_USER = process.env.MQTT_USER || '';
const MQTT_PASS = process.env.MQTT_PASS || '';
const BASE = 'free-sleep';

let client: mqtt.MqttClient | null = null;
let discoveryPublished = false;

function publish(topic: string, payload: unknown, retain = true) {
  if (!client?.connected) return;
  client.publish(`${BASE}/${topic}`, JSON.stringify(payload), { retain, qos: 1 });
}

function publishDiscovery() {
  if (discoveryPublished) return;
  discoveryPublished = true;
  const sensors: Record<string, { name: string; value_template: string; unit?: string; state_topic: string }> = {
    left_temp: { name: 'Left temperature', value_template: '{{ value_json.currentTemperatureF }}', unit: '°F', state_topic: `${BASE}/left/state` },
    right_temp: { name: 'Right temperature', value_template: '{{ value_json.currentTemperatureF }}', unit: '°F', state_topic: `${BASE}/right/state` },
    ambient: { name: 'Room ambient', value_template: '{{ (value_json.amb * 9 / 5 + 32) | round(1) }}', unit: '°F', state_topic: `${BASE}/ambient` },
    fan_top: { name: 'Top fan', value_template: '{{ value_json.fan_top_rpm }}', unit: 'rpm', state_topic: `${BASE}/health` },
    fan_bottom: { name: 'Bottom fan', value_template: '{{ value_json.fan_bottom_rpm }}', unit: 'rpm', state_topic: `${BASE}/health` },
    faults: { name: 'Active faults', value_template: '{{ value_json | length }}', state_topic: `${BASE}/faults` },
  };
  if (!client) return;
  for (const [key, cfg] of Object.entries(sensors)) {
    client.publish(`homeassistant/sensor/free-sleep/${key}/config`, JSON.stringify({
      name: cfg.name, unique_id: `free_sleep_${key}`, state_topic: cfg.state_topic,
      value_template: cfg.value_template, unit_of_measurement: cfg.unit, json_attributes_topic: cfg.state_topic,
    }), { retain: true });
  }
  // Power switches (command topics consumed by HA via the service below).
  for (const side of ['left', 'right']) {
    client.publish(`homeassistant/switch/free-sleep/${side}_power/config`, JSON.stringify({
      name: `${side} power`, unique_id: `free_sleep_${side}_power`,
      state_topic: `${BASE}/${side}/state`, value_template: '{{ value_json.isOn }}',
      command_topic: `${BASE}/${side}/power/set`, payload_on: 'ON', payload_off: 'OFF',
    }), { retain: true });
  }
}

export function startMqttPublisher() {
  if (!MQTT_URL) {
    logger.debug('MQTT_URL not set — Home Assistant bridge disabled');
    return;
  }
  client = mqtt.connect(MQTT_URL, {
    username: MQTT_USER || undefined, password: MQTT_PASS || undefined,
    clientId: `free-sleep-${Math.random().toString(36).slice(2, 8)}`,
    reconnectPeriod: 10000,
  });
  const connectedClient = client;
  connectedClient.on('connect', () => {
    logger.info(`MQTT connected to ${MQTT_URL}`);
    publishDiscovery();
    for (const side of ['left', 'right']) connectedClient.subscribe(`${BASE}/${side}/power/set`);
  });
  client.on('message', async (topic, payload) => {
    const m = topic.match(new RegExp(`^${BASE}/(left|right)/power/set$`));
    if (!m) return;
    try {
      const { updateDeviceStatus } = await import('../routes/deviceStatus/updateDeviceStatus.js');
      await updateDeviceStatus({ [m[1]]: { isOn: payload.toString() === 'ON' } });
    } catch (error) {
      logger.error('MQTT power command failed', error);
    }
  });
  client.on('error', (err) => logger.error('MQTT error', err));

  // Publish a state snapshot every 30s.
  setInterval(async () => {
    try {
      const deviceStatus = await connectFranken().then((f) => f.getDeviceStatus()).catch(() => null);
      if (deviceStatus) {
        publish('left/state', deviceStatus.left);
        publish('right/state', deviceStatus.right);
        publish('device', {
          waterLevel: deviceStatus.waterLevel, isPriming: deviceStatus.isPriming,
          wifiStrength: deviceStatus.wifiStrength, coverVersion: deviceStatus.coverVersion,
          hubVersion: deviceStatus.hubVersion,
        });
      }
      const ambient = await prisma.ambient_temps.findFirst({ orderBy: { timestamp: 'desc' } }).catch(() => null);
      if (ambient) publish('ambient', ambient);
      const bed = await prisma.bed_temps.findFirst({ orderBy: { timestamp: 'desc' } }).catch(() => null);
      if (bed) publish('bedtemp', bed);
      const health = await prisma.health_temps.findFirst({ orderBy: { timestamp: 'desc' } }).catch(() => null);
      if (health) publish('health', health);
      publish('faults', getActiveFaults());
    } catch (error) {
      logger.error('MQTT publish tick failed', error);
    }
  }, 30000);
}
