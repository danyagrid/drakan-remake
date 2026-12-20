import * as THREE from 'three';
import type {
  FlightBalance,
  ModeDebugInfo,
  ModeTransferState,
} from '../../core/types';
import type { IControlMode } from '../ControlModeManager';

/**
 * Stub implementation of Arokh's flight controller for Milestone 2.
 * Shares the IControlMode interface so mounting/dismounting requires no engine loop refactor.
 */
export class FlightMode implements IControlMode {
  public readonly id = 'flight' as const;

  private balance: FlightBalance;
  private readonly position = new THREE.Vector3();
  private yaw = 0;

  constructor(balance: FlightBalance) {
    this.balance = balance;
  }

  setBalance(balance: FlightBalance): void {
    this.balance = balance;
  }

  enter(transfer?: ModeTransferState): void {
    if (transfer) {
      this.position.copy(transfer.position);
      this.yaw = transfer.yaw;
    }
  }

  exit(outTransfer?: ModeTransferState): void {
    if (outTransfer) {
      outTransfer.position.copy(this.position);
      outTransfer.yaw = this.yaw;
    }
  }

  fixedUpdate(_dt: number): void {
    // Reserved for M2 aerodynamics, hover climb, and fire breath using this.balance.
    void this.balance;
  }

  updateCamera(_camera: THREE.PerspectiveCamera, _alpha: number, _frameDt: number): void {
    // Reserved for M2 dynamic flight chase camera.
  }

  getDebugInfo(out: ModeDebugInfo): void {
    out.modeId = this.id;
    out.locomotionState = 'air';
    out.grounded = false;
    out.inWater = false;
    out.submerged = false;
    out.x = this.position.x;
    out.y = this.position.y;
    out.z = this.position.z;
    out.oxygen = 0;
    out.maxOxygen = 0;
    out.speed = 0;
  }

  dispose(): void {
    // No GPU resources allocated in M1 stub.
  }
}
