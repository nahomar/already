/**
 * Zigbee Protocol Adapter (via zigbee2mqtt bridge).
 *
 * Zigbee is the older mesh standard — still extremely common for cheap
 * sensors, bulbs, and battery-powered devices. zigbee2mqtt is the de facto
 * open-source bridge: a USB coordinator dongle + a Node process that
 * translates Zigbee messages to MQTT topics.
 *
 * Our adapter connects to the user's MQTT broker (typically Mosquitto),
 * subscribes to zigbee2mqtt/bridge/devices for discovery, and
 * zigbee2mqtt/{device}/{attribute} for state changes.
 *
 * Setup (once per user deployment):
 *   1. Plug a supported coordinator (Sonoff ZBDongle-E, CC2652, etc.)
 *   2. Install zigbee2mqtt (docker-compose or npm)
 *   3. Install Mosquitto MQTT broker
 *   4. Set ZIGBEE2MQTT_MQTT_URL in server/.env (default: mqtt://localhost:1883)
 *   5. Pair devices via zigbee2mqtt admin UI
 */

import mqtt, { MqttClient } from 'mqtt';
import type { MeshDevice, MeshEvent, ProtocolAdapter, DeviceType } from './mesh';

interface Z2MDevice {
  ieee_address: string;
  friendly_name: string;
  definition?: {
    vendor?: string;
    model?: string;
    description?: string;
    exposes?: Array<{ type: string; name?: string; property?: string }>;
  };
  type: string;              // "EndDevice", "Router", "Coordinator"
}

class ZigbeeAdapter implements ProtocolAdapter {
  readonly protocol = 'zigbee' as const;
  private client: MqttClient | null = null;
  private devices = new Map<string, MeshDevice>();
  private listeners = new Set<(event: MeshEvent) => void>();
  private brokerUrl: string;
  private topicPrefix: string;

  constructor() {
    this.brokerUrl = process.env.ZIGBEE2MQTT_MQTT_URL || '';
    this.topicPrefix = process.env.ZIGBEE2MQTT_TOPIC_PREFIX || 'zigbee2mqtt';
  }

  isAvailable(): boolean {
    return Boolean(this.brokerUrl);
  }

  async start(): Promise<void> {
    if (!this.brokerUrl) {
      throw new Error('ZIGBEE2MQTT_MQTT_URL not configured');
    }

    this.client = mqtt.connect(this.brokerUrl, {
      clientId: `already-${Date.now()}`,
      reconnectPeriod: 5000,
    });

    await new Promise<void>((resolve, reject) => {
      if (!this.client) return reject(new Error('No client'));
      const timeout = setTimeout(() => reject(new Error('Connect timeout')), 10_000);
      this.client.once('connect', () => {
        clearTimeout(timeout);
        resolve();
      });
      this.client.once('error', err => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    // Subscribe to device list + state updates
    await new Promise<void>((resolve, reject) => {
      this.client!.subscribe([
        `${this.topicPrefix}/bridge/devices`,
        `${this.topicPrefix}/+`,
      ], err => err ? reject(err) : resolve());
    });

    this.client.on('message', (topic, payload) => this.onMessage(topic, payload));
    console.log(`[Zigbee] Connected to ${this.brokerUrl}`);
  }

  async stop(): Promise<void> {
    if (this.client) {
      this.client.end();
      this.client = null;
    }
    this.devices.clear();
  }

  async listDevices(): Promise<MeshDevice[]> {
    return Array.from(this.devices.values());
  }

  async setState(protocolId: string, state: Record<string, unknown>): Promise<void> {
    if (!this.client) throw new Error('Not connected');
    const topic = `${this.topicPrefix}/${protocolId}/set`;
    this.client.publish(topic, JSON.stringify(state), { qos: 1 });
  }

  onEvent(cb: (event: MeshEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(event: MeshEvent): void {
    for (const l of this.listeners) l(event);
  }

  private onMessage(topic: string, payload: Buffer): void {
    try {
      const text = payload.toString('utf-8');

      if (topic === `${this.topicPrefix}/bridge/devices`) {
        const list = JSON.parse(text) as Z2MDevice[];
        this.processDeviceList(list);
        return;
      }

      // Device state update — topic: zigbee2mqtt/{friendly_name}
      const match = topic.match(new RegExp(`^${this.topicPrefix}/([^/]+)$`));
      if (match) {
        const friendlyName = match[1];
        if (friendlyName === 'bridge') return; // ignore bridge messages

        const device = Array.from(this.devices.values()).find(d => d.protocolId === friendlyName);
        if (!device) return;

        try {
          const newState = JSON.parse(text) as Record<string, unknown>;
          const oldState = device.currentState;
          device.currentState = { ...oldState, ...newState };

          this.emit({
            type: 'state_changed',
            deviceId: device.id,
            oldState,
            newState: device.currentState,
          });
        } catch {
          // Non-JSON payload; ignore
        }
      }
    } catch (err) {
      console.warn('[Zigbee] Message handler error:', err);
    }
  }

  private processDeviceList(list: Z2MDevice[]): void {
    const seenIds = new Set<string>();

    for (const z of list) {
      if (z.type === 'Coordinator') continue;

      const id = `zigbee:${z.ieee_address}`;
      seenIds.add(id);

      const existing = this.devices.get(id);
      const type = this.inferType(z);

      const device: MeshDevice = {
        id,
        protocolId: z.friendly_name,
        protocol: 'zigbee',
        name: z.friendly_name,
        type,
        capabilities: this.inferCapabilities(z),
        currentState: existing?.currentState ?? {},
        online: true,
      };

      this.devices.set(id, device);

      if (!existing) {
        this.emit({ type: 'device_added', device });
      }
    }

    // Remove gone devices
    for (const id of this.devices.keys()) {
      if (!seenIds.has(id)) {
        this.devices.delete(id);
        this.emit({ type: 'device_removed', deviceId: id });
      }
    }
  }

  private inferType(z: Z2MDevice): DeviceType {
    const model = (z.definition?.model ?? '').toLowerCase();
    const desc = (z.definition?.description ?? '').toLowerCase();
    const combined = `${model} ${desc}`;

    if (/bulb|light|led|downlight/.test(combined)) return 'light';
    if (/switch/.test(combined)) return 'switch';
    if (/plug|outlet/.test(combined)) return 'outlet';
    if (/lock/.test(combined)) return 'lock';
    if (/thermostat|climate/.test(combined)) return 'thermostat';
    if (/sensor|detector/.test(combined)) return 'sensor';
    if (/fan/.test(combined)) return 'fan';
    if (/curtain|blind|shade/.test(combined)) return 'curtain';
    return 'unknown';
  }

  private inferCapabilities(z: Z2MDevice): string[] {
    const caps = new Set<string>();
    for (const expose of z.definition?.exposes ?? []) {
      const name = expose.property ?? expose.name ?? '';
      if (name === 'state') caps.add('on_off');
      if (name === 'brightness') caps.add('brightness');
      if (name === 'color_temp') caps.add('color_temp');
      if (name === 'color') caps.add('color');
      if (name === 'temperature') caps.add('temperature');
      if (name === 'humidity') caps.add('humidity');
    }
    return Array.from(caps);
  }
}

export const zigbeeAdapter = new ZigbeeAdapter();
