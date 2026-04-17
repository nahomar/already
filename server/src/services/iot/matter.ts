/**
 * Matter Protocol Adapter.
 *
 * Matter (formerly CHIP) is the new cross-vendor smart-home standard backed
 * by Apple, Google, Amazon, and the CSA. Devices shipping since late 2022
 * support it natively.
 *
 * Implementation strategy:
 *   - Use @project-chip/matter-node.js (or matter.js) as the controller
 *   - Run a lightweight commissioning server that users pair devices with
 *   - Persist commissioned device credentials to disk (FabricManager)
 *   - Expose the ProtocolAdapter interface to the mesh
 *
 * NOTE: matter-node.js requires Node 18+ with node-mdns and can be heavy
 * to install (native builds). This file provides the interface — the actual
 * import is behind a dynamic require so the rest of the server runs without
 * Matter configured.
 */

import type { MeshDevice, MeshEvent, ProtocolAdapter } from './mesh';

interface MatterNodeLib {
  MatterServer?: unknown;
  CommissioningController?: unknown;
}

function tryLoadMatter(): MatterNodeLib | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('@project-chip/matter-node.js');
  } catch {
    return null;
  }
}

class MatterAdapter implements ProtocolAdapter {
  readonly protocol = 'matter' as const;
  private lib: MatterNodeLib | null = null;
  private controller: unknown = null;
  private devices = new Map<string, MeshDevice>();
  private eventListeners = new Set<(event: MeshEvent) => void>();

  isAvailable(): boolean {
    if (!this.lib) this.lib = tryLoadMatter();
    return this.lib !== null;
  }

  async start(): Promise<void> {
    this.lib = tryLoadMatter();
    if (!this.lib) {
      throw new Error('@project-chip/matter-node.js not installed');
    }

    // In production:
    //   this.controller = new this.lib.CommissioningController({
    //     environment: { storage: new FileStorage('./matter-storage') },
    //     autoConnect: true,
    //   });
    //   await this.controller.start();
    //
    //   this.controller.on('deviceAdded', (node) => { ... });
    //   this.controller.on('deviceAttributeChanged', (node, attr) => { ... });

    console.log('[Matter] Adapter started (stub mode — wire @project-chip/matter-node.js controller)');
  }

  async stop(): Promise<void> {
    // In production: await this.controller?.stop();
    this.devices.clear();
    this.eventListeners.clear();
  }

  async listDevices(): Promise<MeshDevice[]> {
    return Array.from(this.devices.values());
  }

  async setState(protocolId: string, state: Record<string, unknown>): Promise<void> {
    // In production: locate the Matter node by ID, send appropriate cluster command.
    // E.g., OnOff cluster: node.getClusterServer(OnOffCluster).setOnAttribute(state.on)
    console.log(`[Matter] setState stub: ${protocolId}`, state);
  }

  onEvent(cb: (event: MeshEvent) => void): () => void {
    this.eventListeners.add(cb);
    return () => this.eventListeners.delete(cb);
  }

  /**
   * Commissioning: user pairs a new device.
   * Flow: user points phone camera at the device's QR → phone sends the
   * Matter onboarding payload to this server → adapter commissions the
   * device onto our fabric.
   */
  async commissionDevice(_qrPayload: string): Promise<{ success: boolean; nodeId?: string; error?: string }> {
    if (!this.lib) return { success: false, error: 'Matter not installed' };
    // In production:
    //   const options = QrCodeDecoder.decode(qrPayload);
    //   const node = await this.controller.commissionNode({ commissioning: options });
    //   return { success: true, nodeId: node.nodeId };
    return { success: false, error: 'Not yet implemented (needs matter-node.js wiring)' };
  }
}

export const matterAdapter = new MatterAdapter();
