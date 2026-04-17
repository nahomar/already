/**
 * Home Assistant Integration — the "physical world" for ALREADY.
 *
 * JARVIS controlled Tony's mansion: lights, locks, climate, coffee machine,
 * the workshop robots (DUM-E, U), security. ALREADY talks to Home Assistant,
 * which in turn talks to HomeKit, Matter, Zigbee, Z-Wave, and 2000+ brands.
 *
 * WebSocket protocol reference:
 *   https://developers.home-assistant.io/docs/api/websocket
 *
 * Protocol flow:
 *   1. Connect → server sends { type: 'auth_required', ha_version }
 *   2. Client → { type: 'auth', access_token }
 *   3. Server → { type: 'auth_ok' } or { type: 'auth_invalid', message }
 *   4. Client subscribes → { id: N, type: 'subscribe_events', event_type: 'state_changed' }
 *   5. Server → { id: N, type: 'result', success: true }
 *   6. Server pushes events → { id: N, type: 'event', event: {...} }
 *   7. Client pings every 30s → { id: M, type: 'ping' }
 *   8. Server pongs → { id: M, type: 'pong' }
 */

import type { SignalInput } from '../ai/pipeline';
import { v4 as uuidv4 } from 'uuid';

export interface HADevice {
  entityId: string;
  name: string;
  state: string;
  domain: string;
  attributes: Record<string, unknown>;
}

export interface HAConfig {
  baseUrl: string;
  accessToken: string;
}

type HAMessage =
  | { type: 'auth_required'; ha_version: string }
  | { type: 'auth'; access_token: string }
  | { type: 'auth_ok'; ha_version: string }
  | { type: 'auth_invalid'; message: string }
  | { id: number; type: 'subscribe_events'; event_type?: string }
  | { id: number; type: 'result'; success: boolean; error?: { code: string; message: string } }
  | { id: number; type: 'event'; event: HAStateChangedEvent }
  | { id: number; type: 'ping' }
  | { id: number; type: 'pong' };

interface HAStateChangedEvent {
  event_type: 'state_changed';
  data: {
    entity_id: string;
    old_state: HAEntityState | null;
    new_state: HAEntityState | null;
  };
  origin: 'LOCAL' | 'REMOTE';
  time_fired: string;
}

interface HAEntityState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
}

type EventCallback = (signal: SignalInput) => void;

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timeoutId: ReturnType<typeof setTimeout>;
}

class HomeAssistantService {
  private config: HAConfig | null = null;
  private ws: WebSocket | null = null;
  private nextMessageId = 1;
  private pendingRequests = new Map<number, PendingRequest>();
  private authenticated = false;
  private subscriptionId: number | null = null;
  private pingIntervalId: ReturnType<typeof setInterval> | null = null;
  private reconnectAttempts = 0;
  private activeUserId: string | null = null;
  private activeCallback: EventCallback | null = null;
  private shouldReconnect = false;

  connect(config: HAConfig): void {
    this.config = config;
    console.log('[HA] Connected to', config.baseUrl);
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.teardownWebSocket();
    this.config = null;
  }

  isConnected(): boolean {
    return this.config !== null;
  }

  isSubscribed(): boolean {
    return this.authenticated && this.subscriptionId !== null;
  }

  // ─── REST API ──────────────────────────────────────────────

  async getDevices(): Promise<HADevice[]> {
    if (!this.config) throw new Error('Home Assistant not connected');

    const res = await fetch(`${this.config.baseUrl}/api/states`, {
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (!res.ok) throw new Error(`HA returned ${res.status}`);

    const data = (await res.json()) as Array<{
      entity_id: string;
      state: string;
      attributes: Record<string, unknown>;
    }>;

    return data.map(e => ({
      entityId: e.entity_id,
      name: (e.attributes.friendly_name as string) || e.entity_id,
      state: e.state,
      domain: e.entity_id.split('.')[0],
      attributes: e.attributes,
    }));
  }

  async callService(
    domain: string,
    service: string,
    entityId: string,
    data?: Record<string, unknown>
  ): Promise<void> {
    if (!this.config) throw new Error('Home Assistant not connected');

    const res = await fetch(`${this.config.baseUrl}/api/services/${domain}/${service}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ entity_id: entityId, ...(data || {}) }),
    });

    if (!res.ok) throw new Error(`HA service call failed: ${res.status}`);
  }

  async turnOn(entityId: string): Promise<void> {
    const domain = entityId.split('.')[0];
    await this.callService(domain, 'turn_on', entityId);
  }

  async turnOff(entityId: string): Promise<void> {
    const domain = entityId.split('.')[0];
    await this.callService(domain, 'turn_off', entityId);
  }

  async lock(entityId: string): Promise<void> {
    await this.callService('lock', 'lock', entityId);
  }

  async unlock(entityId: string): Promise<void> {
    await this.callService('lock', 'unlock', entityId);
  }

  async setTemperature(entityId: string, temperature: number): Promise<void> {
    await this.callService('climate', 'set_temperature', entityId, { temperature });
  }

  async activateMode(mode: 'wind_down' | 'focus' | 'leaving' | 'sleep' | 'morning'): Promise<void> {
    const sceneMap: Record<string, string> = {
      wind_down: 'scene.wind_down',
      focus: 'scene.focus',
      leaving: 'scene.leaving_home',
      sleep: 'scene.bedtime',
      morning: 'scene.good_morning',
    };
    const sceneId = sceneMap[mode];
    if (sceneId) {
      await this.callService('scene', 'turn_on', sceneId);
    }
  }

  // ─── WebSocket API ─────────────────────────────────────────

  /**
   * Subscribe to state-changed events. Returns an unsubscribe function.
   * Auto-reconnects with exponential backoff on network failure.
   */
  async subscribeToEvents(onEvent: EventCallback, userId: string): Promise<() => void> {
    if (!this.config) throw new Error('Home Assistant not connected');

    this.activeCallback = onEvent;
    this.activeUserId = userId;
    this.shouldReconnect = true;

    await this.openWebSocket();

    return () => {
      this.shouldReconnect = false;
      this.teardownWebSocket();
    };
  }

  private async openWebSocket(): Promise<void> {
    if (!this.config) return;

    const wsUrl = this.config.baseUrl.replace(/^http/, 'ws') + '/api/websocket';
    const ws = new WebSocket(wsUrl);
    this.ws = ws;
    this.authenticated = false;
    this.subscriptionId = null;

    ws.addEventListener('open', () => {
      console.log('[HA] WebSocket open — awaiting auth_required');
    });

    ws.addEventListener('message', (event) => {
      void this.handleMessage((event as MessageEvent).data as string);
    });

    ws.addEventListener('close', (event) => {
      const evt = event as CloseEvent;
      console.log(`[HA] WS closed (code=${evt.code}, reason=${evt.reason || 'none'})`);
      this.clearPingInterval();
      this.authenticated = false;
      this.subscriptionId = null;

      if (this.shouldReconnect && this.config) {
        this.scheduleReconnect();
      }
    });

    ws.addEventListener('error', (err) => {
      console.error('[HA] WS error:', err);
    });
  }

  private async handleMessage(raw: string): Promise<void> {
    let msg: HAMessage;
    try {
      msg = JSON.parse(raw) as HAMessage;
    } catch (err) {
      console.error('[HA] Invalid JSON:', err);
      return;
    }

    switch (msg.type) {
      case 'auth_required':
        console.log(`[HA] Server requested auth (version ${msg.ha_version})`);
        this.send({ type: 'auth', access_token: this.config!.accessToken });
        break;

      case 'auth_ok':
        console.log(`[HA] Authenticated (server version ${msg.ha_version})`);
        this.authenticated = true;
        this.reconnectAttempts = 0;
        await this.subscribe();
        this.startPingInterval();
        break;

      case 'auth_invalid':
        console.error('[HA] Authentication failed:', msg.message);
        this.shouldReconnect = false;
        this.teardownWebSocket();
        break;

      case 'result': {
        const pending = this.pendingRequests.get(msg.id);
        if (pending) {
          clearTimeout(pending.timeoutId);
          this.pendingRequests.delete(msg.id);
          if (msg.success) {
            pending.resolve(msg);
          } else {
            pending.reject(new Error(`HA error ${msg.error?.code}: ${msg.error?.message}`));
          }
        }
        break;
      }

      case 'event':
        this.handleStateChangedEvent(msg);
        break;

      case 'pong':
        // heartbeat received, all is well
        break;

      default:
        console.warn('[HA] Unknown message type:', (msg as { type: string }).type);
    }
  }

  private handleStateChangedEvent(msg: { id: number; type: 'event'; event: HAStateChangedEvent }): void {
    if (!this.activeCallback || !this.activeUserId) return;
    if (msg.event.event_type !== 'state_changed') return;

    const { entity_id, new_state, old_state } = msg.event.data;
    if (!new_state) return; // entity removed

    // Skip noisy intermediate state changes (e.g. sensor.temperature ticking)
    if (old_state && old_state.state === new_state.state) return;

    const domain = entity_id.split('.')[0];
    const signal: SignalInput = {
      id: uuidv4(),
      userId: this.activeUserId,
      sourceType: 'home',
      signalType: `home.${domain}_state_changed`,
      categoryId: this.categoryForDomain(domain),
      payload: {
        entityId: entity_id,
        oldState: old_state?.state ?? null,
        newState: new_state.state,
        attributes: new_state.attributes,
        timeFired: msg.event.time_fired,
      },
    };

    this.activeCallback(signal);
  }

  private categoryForDomain(domain: string): string {
    if (['light', 'switch', 'cover', 'fan', 'climate', 'vacuum'].includes(domain)) return 'home';
    if (['lock', 'alarm_control_panel', 'binary_sensor'].includes(domain)) return 'safety';
    if (['person', 'device_tracker', 'zone'].includes(domain)) return 'social';
    if (['sensor'].includes(domain)) return 'home';
    return 'home';
  }

  private async subscribe(): Promise<void> {
    const id = this.nextMessageId++;
    this.subscriptionId = id;

    const result = await this.request(id, {
      id,
      type: 'subscribe_events',
      event_type: 'state_changed',
    });

    console.log('[HA] Subscribed to state_changed events (sub id', id, ')');
    return result as unknown as void;
  }

  private request(id: number, payload: unknown, timeoutMs: number = 10_000): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`HA request ${id} timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pendingRequests.set(id, { resolve, reject, timeoutId });
      this.send(payload);
    });
  }

  private send(payload: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn('[HA] Send dropped — WS not open');
      return;
    }
    this.ws.send(JSON.stringify(payload));
  }

  private startPingInterval(): void {
    this.clearPingInterval();
    this.pingIntervalId = setInterval(async () => {
      if (!this.authenticated || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      try {
        const id = this.nextMessageId++;
        await this.request(id, { id, type: 'ping' }, 5_000);
      } catch (err) {
        console.warn('[HA] Ping failed, closing WS to trigger reconnect:', err);
        this.ws?.close();
      }
    }, 30_000);
  }

  private clearPingInterval(): void {
    if (this.pingIntervalId) {
      clearInterval(this.pingIntervalId);
      this.pingIntervalId = null;
    }
  }

  private scheduleReconnect(): void {
    this.reconnectAttempts += 1;
    const delay = Math.min(30_000, 1000 * Math.pow(2, this.reconnectAttempts - 1));
    console.log(`[HA] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
    setTimeout(() => {
      if (this.shouldReconnect) {
        void this.openWebSocket();
      }
    }, delay);
  }

  private teardownWebSocket(): void {
    this.clearPingInterval();
    for (const [id, pending] of this.pendingRequests) {
      clearTimeout(pending.timeoutId);
      pending.reject(new Error('WebSocket closing'));
      this.pendingRequests.delete(id);
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.authenticated = false;
    this.subscriptionId = null;
  }
}

export const homeAssistant = new HomeAssistantService();
