/**
 * IoT Mesh — unified device abstraction across protocols.
 *
 * JARVIS had every appliance in Stark Tower wired in. We support:
 *   - Matter (most new WiFi + Thread devices, 2023+)
 *   - Zigbee (via MQTT bridge — zigbee2mqtt)
 *   - HomeKit (via iOS native HMHome bridge)
 *   - Home Assistant (already built, covers everything else)
 *
 * The mesh layer gives a single interface. JS code calls `mesh.setState()`
 * regardless of which protocol the underlying device speaks.
 *
 * Device discovery: each protocol adapter reports its devices via
 * `onDevicesChanged` → mesh aggregates → exposes unified list.
 */

import { EventEmitter } from 'events';

export type DeviceProtocol = 'matter' | 'zigbee' | 'homekit' | 'home_assistant';

export type DeviceType =
  | 'light'
  | 'switch'
  | 'outlet'
  | 'lock'
  | 'thermostat'
  | 'sensor'
  | 'fan'
  | 'curtain'
  | 'speaker'
  | 'camera'
  | 'appliance'
  | 'unknown';

export interface MeshDevice {
  id: string;                 // globally unique within mesh
  protocolId: string;         // protocol-specific id
  protocol: DeviceProtocol;
  name: string;
  type: DeviceType;
  room?: string;
  capabilities: string[];     // ['on_off', 'brightness', 'color_temp']
  currentState: Record<string, unknown>;
  online: boolean;
}

export interface ProtocolAdapter {
  readonly protocol: DeviceProtocol;
  isAvailable(): boolean;
  start(): Promise<void>;
  stop(): Promise<void>;
  listDevices(): Promise<MeshDevice[]>;
  setState(deviceId: string, state: Record<string, unknown>): Promise<void>;
  onEvent(cb: (event: MeshEvent) => void): () => void;
}

export type MeshEvent =
  | { type: 'device_added'; device: MeshDevice }
  | { type: 'device_removed'; deviceId: string }
  | { type: 'state_changed'; deviceId: string; oldState: Record<string, unknown>; newState: Record<string, unknown> }
  | { type: 'device_offline'; deviceId: string }
  | { type: 'device_online'; deviceId: string };

export const meshEvents = new EventEmitter();

class IoTMeshService {
  private adapters = new Map<DeviceProtocol, ProtocolAdapter>();
  private devices = new Map<string, MeshDevice>();  // mesh.id → device
  private subscriptions: Array<() => void> = [];

  registerAdapter(adapter: ProtocolAdapter): void {
    this.adapters.set(adapter.protocol, adapter);
    console.log(`[Mesh] Registered adapter: ${adapter.protocol}`);
  }

  async start(): Promise<void> {
    for (const adapter of this.adapters.values()) {
      if (!adapter.isAvailable()) {
        console.log(`[Mesh] ${adapter.protocol} unavailable, skipping`);
        continue;
      }
      try {
        await adapter.start();
        const devices = await adapter.listDevices();
        for (const d of devices) this.mergeDevice(d);

        const unsub = adapter.onEvent(e => this.handleAdapterEvent(adapter, e));
        this.subscriptions.push(unsub);
      } catch (err) {
        console.error(`[Mesh] Failed to start ${adapter.protocol}:`, err);
      }
    }
    console.log(`[Mesh] Started with ${this.devices.size} devices`);
  }

  async stop(): Promise<void> {
    for (const unsub of this.subscriptions) unsub();
    this.subscriptions = [];
    for (const adapter of this.adapters.values()) {
      try { await adapter.stop(); } catch { /* ignore */ }
    }
  }

  private handleAdapterEvent(adapter: ProtocolAdapter, event: MeshEvent): void {
    if (event.type === 'device_added') this.mergeDevice(event.device);
    else if (event.type === 'device_removed') this.devices.delete(event.deviceId);
    else if (event.type === 'state_changed') {
      const device = this.devices.get(event.deviceId);
      if (device) device.currentState = event.newState;
    } else if (event.type === 'device_offline') {
      const device = this.devices.get(event.deviceId);
      if (device) device.online = false;
    } else if (event.type === 'device_online') {
      const device = this.devices.get(event.deviceId);
      if (device) device.online = true;
    }
    meshEvents.emit('event', event);
  }

  private mergeDevice(device: MeshDevice): void {
    this.devices.set(device.id, device);
  }

  listDevices(): MeshDevice[] {
    return Array.from(this.devices.values());
  }

  getDevice(id: string): MeshDevice | null {
    return this.devices.get(id) ?? null;
  }

  async setState(deviceId: string, state: Record<string, unknown>): Promise<void> {
    const device = this.devices.get(deviceId);
    if (!device) throw new Error(`Unknown device: ${deviceId}`);

    const adapter = this.adapters.get(device.protocol);
    if (!adapter) throw new Error(`No adapter for protocol: ${device.protocol}`);

    await adapter.setState(device.protocolId, state);
    device.currentState = { ...device.currentState, ...state };
  }

  // High-level helpers

  async turnOn(deviceId: string): Promise<void> {
    await this.setState(deviceId, { on: true });
  }

  async turnOff(deviceId: string): Promise<void> {
    await this.setState(deviceId, { on: false });
  }

  async setBrightness(deviceId: string, level: number): Promise<void> {
    await this.setState(deviceId, { brightness: Math.max(0, Math.min(100, level)) });
  }

  async setTemperature(deviceId: string, temperature: number): Promise<void> {
    await this.setState(deviceId, { target_temperature: temperature });
  }

  async runScene(deviceIds: string[], state: Record<string, unknown>): Promise<void> {
    await Promise.all(deviceIds.map(id => this.setState(id, state).catch(err => {
      console.warn(`[Mesh] Scene apply failed for ${id}:`, err);
    })));
  }
}

export const iotMesh = new IoTMeshService();
