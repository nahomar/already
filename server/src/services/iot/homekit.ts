/**
 * HomeKit Protocol Adapter.
 *
 * HomeKit is Apple-only and can only be accessed from native iOS code (HMHome).
 * This server-side adapter is a REST/WebSocket *bridge* — the actual HomeKit
 * work happens in the iOS app, which syncs state up to this server.
 *
 * Flow:
 *   1. User enables HomeKit bridge in the iOS app settings
 *   2. App uses HMHomeManager to enumerate homes/rooms/accessories
 *   3. App POSTs the accessory list to /api/iot/homekit/sync
 *   4. When user triggers a HomeKit device via ALREADY, server POSTs
 *      back a "command" to the app, which executes the HMCharacteristic write
 *
 * Alternatives: if a user runs a HomeBridge server on their local network,
 * we can skip the phone bridge and talk to HomeBridge over HTTP directly.
 */

import type { MeshDevice, MeshEvent, ProtocolAdapter } from './mesh';

interface HomeKitAccessorySync {
  uuid: string;
  name: string;
  room?: string;
  category: string;
  services: Array<{
    type: string;
    characteristics: Array<{ type: string; value: unknown }>;
  }>;
}

type PendingCommand = {
  id: string;
  deviceId: string;
  state: Record<string, unknown>;
  createdAt: string;
};

class HomeKitAdapter implements ProtocolAdapter {
  readonly protocol = 'homekit' as const;
  private devices = new Map<string, MeshDevice>();
  private listeners = new Set<(event: MeshEvent) => void>();
  private pendingCommands = new Map<string, PendingCommand[]>(); // userId → commands

  isAvailable(): boolean {
    // Always true — this is a bridge service that accepts iOS-client syncs
    // even before any device is registered. Set HOMEKIT_BRIDGE_ENABLED=false
    // to disable the adapter entirely.
    return process.env.HOMEKIT_BRIDGE_ENABLED !== 'false';
  }

  async start(): Promise<void> {
    console.log('[HomeKit] Adapter ready — awaiting iOS client sync');
  }

  async stop(): Promise<void> {
    this.devices.clear();
    this.pendingCommands.clear();
  }

  async listDevices(): Promise<MeshDevice[]> {
    return Array.from(this.devices.values());
  }

  /**
   * Called by the iOS app via POST /api/iot/homekit/sync.
   * Replaces the device list for this user.
   */
  syncFromClient(userId: string, accessories: HomeKitAccessorySync[]): void {
    const userPrefix = `homekit:${userId}:`;

    // Remove prior homekit devices for this user
    for (const [id, device] of this.devices) {
      if (device.protocol === 'homekit' && id.startsWith(userPrefix)) {
        this.devices.delete(id);
        this.emit({ type: 'device_removed', deviceId: id });
      }
    }

    for (const acc of accessories) {
      const id = `${userPrefix}${acc.uuid}`;
      const device: MeshDevice = {
        id,
        protocolId: acc.uuid,
        protocol: 'homekit',
        name: acc.name,
        room: acc.room,
        type: this.mapCategory(acc.category),
        capabilities: this.inferCapabilities(acc),
        currentState: this.extractState(acc),
        online: true,
      };
      this.devices.set(id, device);
      this.emit({ type: 'device_added', device });
    }
  }

  async setState(protocolId: string, state: Record<string, unknown>): Promise<void> {
    // Find the device to determine which user's iOS client should handle it
    const device = Array.from(this.devices.values()).find(d => d.protocolId === protocolId);
    if (!device) throw new Error(`Unknown HomeKit device: ${protocolId}`);

    const userId = device.id.split(':')[1];
    const queue = this.pendingCommands.get(userId) ?? [];
    queue.push({
      id: crypto.randomUUID(),
      deviceId: protocolId,
      state,
      createdAt: new Date().toISOString(),
    });
    this.pendingCommands.set(userId, queue);
  }

  /**
   * iOS client polls this to get pending commands.
   */
  drainCommands(userId: string): PendingCommand[] {
    const queue = this.pendingCommands.get(userId) ?? [];
    this.pendingCommands.set(userId, []);
    return queue;
  }

  onEvent(cb: (event: MeshEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(event: MeshEvent): void {
    for (const l of this.listeners) l(event);
  }

  private mapCategory(cat: string): MeshDevice['type'] {
    const c = cat.toLowerCase();
    if (c.includes('light') || c === 'lightbulb') return 'light';
    if (c === 'switch') return 'switch';
    if (c === 'outlet') return 'outlet';
    if (c === 'lock') return 'lock';
    if (c.includes('thermostat')) return 'thermostat';
    if (c === 'sensor') return 'sensor';
    if (c === 'fan') return 'fan';
    if (c === 'window covering') return 'curtain';
    if (c === 'speaker') return 'speaker';
    if (c.includes('camera')) return 'camera';
    return 'unknown';
  }

  private inferCapabilities(acc: HomeKitAccessorySync): string[] {
    const caps = new Set<string>();
    for (const service of acc.services) {
      for (const char of service.characteristics) {
        const t = char.type.toLowerCase();
        if (t.includes('on')) caps.add('on_off');
        if (t.includes('brightness')) caps.add('brightness');
        if (t.includes('color temperature')) caps.add('color_temp');
        if (t.includes('hue') || t.includes('saturation')) caps.add('color');
        if (t.includes('target temperature')) caps.add('temperature');
        if (t.includes('lock')) caps.add('lock');
      }
    }
    return Array.from(caps);
  }

  private extractState(acc: HomeKitAccessorySync): Record<string, unknown> {
    const state: Record<string, unknown> = {};
    for (const service of acc.services) {
      for (const char of service.characteristics) {
        const t = char.type.toLowerCase();
        if (t.includes('on')) state.on = char.value;
        else if (t.includes('brightness')) state.brightness = char.value;
        else if (t.includes('current temperature')) state.current_temperature = char.value;
      }
    }
    return state;
  }
}

export const homekitAdapter = new HomeKitAdapter();
