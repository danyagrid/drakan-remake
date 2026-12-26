import { standardCode } from './KeyBindings';

/** Reload and the developer tools stay the browser's. */
const BROWSER_CODES = new Set<string>(['KeyR', 'KeyI', 'KeyL', 'KeyT', 'KeyN']);

const PREVENT_DEFAULT_CODES = new Set<string>([
  'Space',
  'Tab',
  'F3',
  'AltLeft',
  'AltRight',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

export interface MouseDelta {
  x: number;
  y: number;
}

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly keysDown = new Set<string>();
  private readonly keysPressed = new Set<string>();
  private readonly mouseButtonsDown = new Set<number>();
  private readonly mouseButtonsPressed = new Set<number>();

  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private wheelDelta = 0;
  private pointerLocked = false;
  private pointerLockEnabled = true;
  private dragging = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private touchMode = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchRun = false;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;
  private readonly onMouseMoveBound: (e: MouseEvent) => void;
  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onPointerLockChangeBound: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onBlurBound = this.handleBlur.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onWheelBound = this.handleWheel.bind(this);
    this.onContextMenuBound = this.handleContextMenu.bind(this);
    this.onPointerLockChangeBound = this.handlePointerLockChange.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound, { passive: false });
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    this.canvas.addEventListener('mousedown', this.onMouseDownBound);
    // The right button (block) also counts over the HUD, which lies on top of the canvas when the pointer is not locked.
    window.addEventListener('mousedown', this.onWindowMouseDownBound);
    this.canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenuBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
  }

  setPointerLockEnabled(enabled: boolean): void {
    this.pointerLockEnabled = enabled;
    if (!enabled && this.pointerLocked) {
      document.exitPointerLock();
    }
  }

  /** Touch mode never asks for pointer lock; TouchControls feeds the methods below. */
  isTouchMode(): boolean {
    return this.touchMode;
  }

  setTouchMode(enabled: boolean): void {
    this.touchMode = enabled;
  }

  /** x: right, y: forward, each -1..1. */
  setTouchMove(x: number, y: number, run: boolean): void {
    this.touchMoveX = x;
    this.touchMoveY = y;
    this.touchRun = run;
  }

  getTouchMoveX(): number {
    return this.touchMoveX;
  }

  getTouchMoveY(): number {
    return this.touchMoveY;
  }

  isTouchRunning(): boolean {
    return this.touchRun;
  }

  addTouchLook(dx: number, dy: number): void {
    this.mouseDeltaX += dx;
    this.mouseDeltaY += dy;
  }

  pressVirtualKey(code: string): void {
    this.keysPressed.add(code);
    this.keysDown.add(code);
  }

  releaseVirtualKey(code: string): void {
    this.keysDown.delete(code);
  }

  pressVirtualMouse(button: number): void {
    this.mouseButtonsPressed.add(button);
    this.mouseButtonsDown.add(button);
  }

  releaseVirtualMouse(button: number): void {
    this.mouseButtonsDown.delete(button);
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  requestPointerLock(): void {
    if (this.touchMode || !this.pointerLockEnabled || this.pointerLocked) {
      return;
    }
    try {
      const result = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          // Pointer lock may be rejected in embedded contexts; drag-orbit remains available.
        });
      }
    } catch {
      // Ignore unsupported pointer lock errors.
    }
  }

  isKeyDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  wasKeyPressed(code: string): boolean {
    return this.keysPressed.has(code);
  }

  isMouseDown(button: number): boolean {
    return this.mouseButtonsDown.has(button);
  }

  wasMousePressed(button: number): boolean {
    return this.mouseButtonsPressed.has(button);
  }

  consumeStepEdges(): void {
    this.keysPressed.clear();
    this.mouseButtonsPressed.clear();
  }

  consumeMouseDelta(out: MouseDelta): void {
    out.x = this.mouseDeltaX;
    out.y = this.mouseDeltaY;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
  }

  consumeWheelDelta(): number {
    const d = this.wheelDelta;
    this.wheelDelta = 0;
    return d;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    // Ctrl is a key of the game: Ctrl+D, Ctrl+S or Ctrl+F in a fight must not open the browser's own windows.
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    if (PREVENT_DEFAULT_CODES.has(e.code) || (e.ctrlKey && !typing && /^(Key|Digit)/.test(e.code) && !BROWSER_CODES.has(e.code))) {
      e.preventDefault();
    }
    if (e.ctrlKey) this.ctrlAt = performance.now();
    if (/^Control/.test(e.code)) this.ctrlHeld = true;
    const code = standardCode(e); // the player's own keys
    if (code !== e.code && code) e.preventDefault();
    if (!code) return;
    if (!this.keysDown.has(code)) {
      this.keysPressed.add(code);
    }
    this.keysDown.add(code);
  }

  private ctrlAt = -Infinity;
  /** The browser keeps Ctrl+W to itself: the page never hears that W, so the warning goes by Ctrl alone, for as long as it is down. */
  private ctrlHeld = false;

  /** Ctrl+W (roll while running forward) closes the browser tab, and no page can stop that; the browser can only ask first. */
  ctrlJustUsed(): boolean {
    return this.ctrlHeld || performance.now() - this.ctrlAt < 600;
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (/^Control/.test(e.code)) this.ctrlHeld = false;
    this.keysDown.delete(standardCode(e));
  }

  private handleBlur(): void {
    this.ctrlHeld = false;
    this.keysDown.clear();
    this.keysPressed.clear();
    this.mouseButtonsDown.clear();
    this.mouseButtonsPressed.clear();
    this.dragging = false;
    this.setTouchMove(0, 0, false);
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
  }

  private readonly onWindowMouseDownBound = (e: MouseEvent): void => {
    if (e.button === 2 && e.target !== this.canvas) {
      this.handleMouseDown(e);
    }
  };

  private handleMouseDown(e: MouseEvent): void {
    if (!this.mouseButtonsDown.has(e.button)) {
      this.mouseButtonsPressed.add(e.button);
    }
    this.mouseButtonsDown.add(e.button);

    if (e.button === 0) {
      this.dragging = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      if (this.pointerLockEnabled && !this.pointerLocked) {
        this.requestPointerLock();
      }
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    this.mouseButtonsDown.delete(e.button);
    if (e.button === 0) {
      this.dragging = false;
    }
  }

  private handleContextMenu(e: MouseEvent): void {
    e.preventDefault();
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.pointerLocked) {
      this.mouseDeltaX += e.movementX;
      this.mouseDeltaY += e.movementY;
    } else if (this.dragging) {
      this.mouseDeltaX += e.clientX - this.lastDragX;
      this.mouseDeltaY += e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    }
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    this.wheelDelta += e.deltaY;
  }

  /** Called when the browser ends pointer lock by itself, which it does on Escape: the key never reaches the page then. */
  onPointerLockLost: (() => void) | null = null;

  private handlePointerLockChange(): void {
    const was = this.pointerLocked;
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (was && !this.pointerLocked && this.pointerLockEnabled) {
      this.onPointerLockLost?.();
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    this.canvas.removeEventListener('mousedown', this.onMouseDownBound);
    this.canvas.removeEventListener('wheel', this.onWheelBound);
    this.canvas.removeEventListener('contextmenu', this.onContextMenuBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
  }
}
