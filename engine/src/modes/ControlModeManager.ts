import type * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type {
  ControlModeId,
  ModeDebugInfo,
  ModeTransferState,
} from '../core/types';

export interface IControlMode {
  readonly id: ControlModeId;
  enter(transfer?: ModeTransferState): void;
  exit(outTransfer?: ModeTransferState): void;
  fixedUpdate(dt: number): void;
  updateCamera(camera: THREE.PerspectiveCamera, alpha: number, frameDt: number): void;
  getDebugInfo(out: ModeDebugInfo): void;
  dispose(): void;
}

export class ControlModeManager {
  private readonly eventBus: EventBus;
  private readonly modes = new Map<ControlModeId, IControlMode>();
  private allowedModes = new Set<ControlModeId>(['on_foot']);
  private activeMode: IControlMode | null = null;
  private enabled = true;
  private readonly transferTmp: ModeTransferState;

  constructor(eventBus: EventBus, transferVector: THREE.Vector3) {
    this.eventBus = eventBus;
    this.transferTmp = { position: transferVector, yaw: 0 };
  }

  registerMode(mode: IControlMode): void {
    this.modes.set(mode.id, mode);
  }

  setAllowedModes(modes: readonly ControlModeId[]): void {
    this.allowedModes.clear();
    for (let i = 0; i < modes.length; i += 1) {
      this.allowedModes.add(modes[i]);
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getActiveMode(): IControlMode | null {
    return this.activeMode;
  }

  getActiveModeId(): ControlModeId | null {
    return this.activeMode ? this.activeMode.id : null;
  }

  setMode(id: ControlModeId): boolean {
    if (!this.allowedModes.has(id)) {
      console.warn(`[ControlModeManager] Mode "${id}" is not allowed in the active level.`);
      return false;
    }

    const next = this.modes.get(id);
    if (!next) {
      console.warn(`[ControlModeManager] Mode "${id}" is not registered.`);
      return false;
    }

    if (this.activeMode === next) {
      return true;
    }

    const previousId = this.activeMode ? this.activeMode.id : null;
    if (this.activeMode) {
      this.activeMode.exit(this.transferTmp);
      this.activeMode = next;
      this.activeMode.enter(this.transferTmp);
    } else {
      this.activeMode = next;
      this.activeMode.enter();
    }

    this.eventBus.emit('mode:changed', { mode: id, previous: previousId });
    return true;
  }

  fixedUpdate(dt: number): void {
    if (!this.enabled || !this.activeMode) {
      return;
    }
    this.activeMode.fixedUpdate(dt);
  }

  updateCamera(camera: THREE.PerspectiveCamera, alpha: number, frameDt: number): void {
    if (!this.enabled || !this.activeMode) {
      return;
    }
    this.activeMode.updateCamera(camera, alpha, frameDt);
  }

  getDebugInfo(out: ModeDebugInfo): boolean {
    if (!this.activeMode) {
      return false;
    }
    this.activeMode.getDebugInfo(out);
    return true;
  }

  dispose(): void {
    if (this.activeMode) {
      this.activeMode.exit();
      this.activeMode = null;
    }
    this.modes.forEach((mode) => mode.dispose());
    this.modes.clear();
  }
}
