export const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1;
const MAX_SUBSTEPS = 5;
const STATS_WINDOW_SEC = 0.25;
/** Tick period of the background driver (ms). */
const BACKGROUND_TICK_MS = 16;
/** `&bgtick`: frames this far apart (ms) count as stalled, and the worker steps the game. */
const BACKGROUND_STALL_MS = 100;

/**
 * Test switch `&bgtick` (address bar): keep the game running while its page is hidden (a background tab, a hidden
 * pane), so several instances can run scripted tests side by side. Browsers stop requestAnimationFrame and slow page
 * timers in hidden pages, but timers in a Web Worker keep going; the worker only sends ticks. Off in normal play.
 */
function wantsBackgroundTicks(): boolean {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).has('bgtick') && typeof Worker !== 'undefined';
}

export interface FixedLoopCallbacks {
  onFixedUpdate: (dt: number) => void;
  onRender: (alpha: number, frameDt: number) => void;
}

export class FixedLoop {
  private readonly callbacks: FixedLoopCallbacks;
  private rafId: number | null = null;
  private running = false;
  private paused = false;
  private lastTimestampMs = 0;
  private accumulator = 0;

  private statsElapsed = 0;
  private statsFrames = 0;
  private statsFrameMsSum = 0;

  public fps = 60;
  public frameTimeMs = 16.67;
  public simStepsLastFrame = 0;

  private readonly tickBound: (nowMs: number) => void;
  private backgroundWorker: Worker | null = null;
  private lastFrameMs = 0;
  private readonly visibilityBound: () => void;

  constructor(callbacks: FixedLoopCallbacks) {
    this.callbacks = callbacks;
    this.tickBound = this.tick.bind(this);
    this.visibilityBound = this.handleVisibilityChange.bind(this);
  }

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.accumulator = 0;
    this.lastTimestampMs = performance.now();
    document.addEventListener('visibilitychange', this.visibilityBound);
    this.rafId = requestAnimationFrame(this.tickBound);
    if (wantsBackgroundTicks()) this.startBackgroundTicks();
  }

  private startBackgroundTicks(): void {
    const source = `setInterval(() => postMessage(0), ${BACKGROUND_TICK_MS});`;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    this.backgroundWorker = new Worker(url);
    URL.revokeObjectURL(url);
    this.backgroundWorker.onmessage = () => {
      // Hidden page, or a visible page whose animation frames the app throttles (an occluded pane once ran at
      // 1.5 fps with document.hidden false): step from the worker whenever frames have stalled.
      const now = performance.now();
      if (this.running && (document.hidden || now - this.lastFrameMs > BACKGROUND_STALL_MS)) this.step(now);
    };
  }

  stop(): void {
    if (!this.running) {
      return;
    }
    this.running = false;
    document.removeEventListener('visibilitychange', this.visibilityBound);
    this.backgroundWorker?.terminate();
    this.backgroundWorker = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.accumulator = 0;
    this.lastTimestampMs = performance.now();
  }

  isPaused(): boolean {
    return this.paused;
  }

  private handleVisibilityChange(): void {
    if (!document.hidden) {
      this.lastTimestampMs = performance.now();
      this.accumulator = 0;
    }
  }

  private tick(nowMs: number): void {
    if (!this.running) {
      return;
    }
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.tickBound); // asked for first: an error in one frame must not stop the game for good
    this.step(nowMs);
  }

  /** One frame: fixed steps for the time since the last frame, then a render. */
  private step(nowMs: number): void {

    const rawFrameMs = nowMs - this.lastTimestampMs;
    this.lastTimestampMs = nowMs;

    let frameDt = rawFrameMs * 0.001;
    if (frameDt < 0) {
      frameDt = 0;
    } else if (frameDt > MAX_FRAME_DT) {
      frameDt = MAX_FRAME_DT;
    }

    this.statsElapsed += frameDt;
    this.statsFrames += 1;
    this.statsFrameMsSum += rawFrameMs > 0 ? rawFrameMs : 0;
    if (this.statsElapsed >= STATS_WINDOW_SEC) {
      this.fps = this.statsFrames / this.statsElapsed;
      this.frameTimeMs = this.statsFrameMsSum / this.statsFrames;
      this.statsElapsed = 0;
      this.statsFrames = 0;
      this.statsFrameMsSum = 0;
    }

    let steps = 0;
    if (!this.paused) {
      this.accumulator += frameDt;
      while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
        this.callbacks.onFixedUpdate(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps += 1;
      }
      if (steps >= MAX_SUBSTEPS) {
        this.accumulator = 0;
      }
    }
    this.simStepsLastFrame = steps;

    const alpha = this.paused ? 0 : this.accumulator / FIXED_DT;
    this.callbacks.onRender(alpha, this.paused ? 0 : frameDt);
  }
}
