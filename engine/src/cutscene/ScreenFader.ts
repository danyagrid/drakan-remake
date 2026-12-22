/**
 * The original's Fader object (class 0x88): the screen fades to a colour over "Fade In Time", stays covered for
 * "Faded Time" (-1: until the fader is triggered again), then clears over "Fade Out Time". Scenes and level logic
 * start it with a message (1.1 ends in black this way; 1.2a and 1.3 open from black). Plain overlay, no input.
 * Gemini may restyle or move it into ui/ (it is level logic, so it lives here for now).
 */
export interface FadeSpec {
  color: string;
  fadeIn: number;
  hold: number;
  fadeOut: number;
}

export class ScreenFader {
  private readonly el: HTMLDivElement;
  private spec: FadeSpec | null = null;
  private t = 0;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.setAttribute('aria-hidden', 'true');
    Object.assign(this.el.style, {
      position: 'fixed', inset: '0', pointerEvents: 'none', opacity: '0', zIndex: '40', display: 'none',
    } satisfies Partial<CSSStyleDeclaration>);
    parent.appendChild(this.el);
  }

  /**
   * Start a fade cycle. The original's "Faded Time -1" holds the colour until the fader is triggered again: a trigger
   * while it is held clears it instead of starting over (Ruined Village: "Book 1B" fades to black, "Entrance Stomp"
   * triggers the same fader on the way back and the picture returns).
   */
  start(spec: FadeSpec): void {
    if (this.isHeld()) {
      this.release();
      return;
    }
    this.spec = spec;
    this.t = 0;
    this.el.style.background = spec.color;
    this.el.style.display = 'block';
    this.apply();
  }

  /** A fader held until triggered starts clearing now. */
  release(): void {
    if (this.spec && this.spec.hold < 0) {
      this.spec = { ...this.spec, hold: Math.max(0, this.t - this.spec.fadeIn) };
    }
  }

  /**
   * A skipped scene ends as the whole scene would: a fader it started that waits for a trigger is fully covered at once
   * (else skipping "Book 1B" left the level half faded when Rynn left it, and the way back stayed black).
   */
  settle(): void {
    if (this.spec && this.spec.hold < 0 && this.t < this.spec.fadeIn) {
      this.t = this.spec.fadeIn;
      this.apply();
    }
  }

  /** Covered and waiting for its trigger ("Faded Time" -1). */
  isHeld(): boolean {
    return !!this.spec && this.spec.hold < 0 && this.t >= this.spec.fadeIn;
  }

  /** The fader's state, kept with a level Rynn leaves for a short visit (null: nothing covers the screen). */
  snapshot(): { spec: FadeSpec; t: number } | null {
    return this.spec ? { spec: { ...this.spec }, t: this.t } : null;
  }

  restore(state: { spec: FadeSpec; t: number } | null): void {
    if (!state) return;
    this.start({ ...state.spec });
    this.t = state.t;
    this.apply();
  }

  clear(): void {
    this.spec = null;
    this.el.style.display = 'none';
    this.el.style.opacity = '0';
  }

  /** Covered share now (0..1), for tests. */
  get opacity(): number {
    return this.spec ? Number(this.el.style.opacity) : 0;
  }

  update(dt: number): void {
    if (!this.spec) {
      return;
    }
    this.t += dt;
    this.apply();
  }

  private apply(): void {
    const s = this.spec;
    if (!s) {
      return;
    }
    let a: number;
    if (this.t < s.fadeIn) {
      a = this.t / s.fadeIn;
    } else if (s.hold < 0 || this.t < s.fadeIn + s.hold) {
      a = 1;
    } else if (this.t < s.fadeIn + s.hold + s.fadeOut) {
      a = 1 - (this.t - s.fadeIn - s.hold) / s.fadeOut;
    } else {
      this.clear();
      return;
    }
    this.el.style.opacity = String(Math.max(0, Math.min(1, a)));
  }

  dispose(): void {
    this.el.remove();
  }
}
