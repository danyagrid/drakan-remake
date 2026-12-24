import type { InputManager } from '../core/InputManager';

/** Look speed relative to mouse pixels: a thumb swipe is much shorter than a mouse move. */
const LOOK_SCALE = 2.2;
const STICK_RADIUS = 56;
const STICK_DEADZONE = 0.16;
/** Pushing the stick past this share of its radius runs instead of walking. */
const RUN_THRESHOLD = 0.82;

export interface TouchState {
  canInteract: boolean;
  /** Whether Rynn rides Arokh, could call him, or the level has no Arokh. */
  flight: 'riding' | 'callable' | 'none';
  swimming: boolean;
  cutscene: boolean;
  dead: boolean;
  /** Arokh knows more than fire. */
  breaths: boolean;
  hasBow: boolean;
  bowHeld: boolean;
  arrows: boolean;
  crystals: boolean;
  bladePower: boolean;
}

/** What the buttons call directly instead of pressing a key. */
export interface TouchActions {
  nextQuality(): void;
  bow(): void;
  special(): void;
}

/** True when the primary pointer is a finger. `?touch=1` / `?touch=0` overrides the detection. */
export function isTouchDevice(): boolean {
  const forced = new URLSearchParams(window.location.search).get('touch');
  if (forced !== null) {
    return forced !== '0';
  }
  return window.matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
}

/** Enter fullscreen landscape. Both calls are optional extras, so refusals are ignored. */
export async function enterFullscreenLandscape(): Promise<void> {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
    const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    await orientation.lock?.('landscape');
  } catch {
    // Not allowed here: the game still runs in the normal page.
  }
}

/** On-screen joystick, look area and action buttons that feed InputManager. */
export class TouchControls {
  private readonly input: InputManager;
  private readonly layer: HTMLDivElement;
  private readonly stick: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private readonly interactBtn: HTMLButtonElement;
  private readonly jumpBtn: HTMLButtonElement;
  private readonly dodgeBtn: HTMLButtonElement;
  private readonly skipBtn: HTMLButtonElement;
  private readonly attackBtn: HTMLButtonElement;
  private readonly callBtn: HTMLButtonElement;

  private stickPointer = -1;
  private stickX = 0;
  private stickY = 0;
  private lookPointer = -1;
  private lookX = 0;
  private lookY = 0;
  private readonly crouchBtn: HTMLButtonElement;
  private readonly blockBtn: HTMLButtonElement;
  private readonly specialBtn: HTMLButtonElement;
  private readonly weaponBtn: HTMLButtonElement;
  private readonly pocketBtn: HTMLButtonElement;
  private readonly potionBtn: HTMLButtonElement;
  private readonly bowBtn: HTMLButtonElement;
  private readonly arrowsBtn: HTMLButtonElement;
  private readonly crystalBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly powerBtn: HTMLButtonElement;
  private swimming = false;
  private riding = false;
  private readonly releases = new Map<HTMLElement, () => void>();
  private readonly onReleaseAllBound: () => void;

  constructor(root: HTMLElement, input: InputManager, does: TouchActions) {
    this.input = input;
    this.input.setTouchMode(true);
    document.documentElement.classList.add('touch');

    this.layer = document.createElement('div');
    this.layer.className = 'touch-layer';

    const moveZone = document.createElement('div');
    moveZone.className = 'touch-zone touch-zone-move';
    const lookZone = document.createElement('div');
    lookZone.className = 'touch-zone touch-zone-look';

    this.stick = document.createElement('div');
    this.stick.className = 'touch-stick';
    this.knob = document.createElement('div');
    this.knob.className = 'touch-knob';
    this.stick.appendChild(this.knob);

    this.layer.append(moveZone, lookZone, this.stick);
    this.bindStick(moveZone);
    this.bindLook(lookZone);

    const actions = document.createElement('div');
    actions.className = 'touch-actions';
    const hold = (label: string, cls: string, down: () => void, up: () => void): HTMLButtonElement => {
      const btn = this.makeButton(label, cls);
      this.bindHold(btn, down, up);
      actions.appendChild(btn);
      return btn;
    };
    const key = (label: string, cls: string, code: string): HTMLButtonElement =>
      hold(label, cls, () => input.pressVirtualKey(code), () => input.releaseVirtualKey(code));

    this.attackBtn = hold('Attack', 'attack', () => input.pressVirtualMouse(0), () => input.releaseVirtualMouse(0));
    this.blockBtn = hold('Block', 'block', () => input.pressVirtualMouse(2), () => input.releaseVirtualMouse(2));
    this.jumpBtn = key('Jump', 'jump', 'Space');
    // Dodge on land, dive (hold) in water.
    let dodgeCode = 'AltLeft';
    this.dodgeBtn = hold(
      'Dodge',
      'dodge',
      () => {
        dodgeCode = this.swimming || this.riding ? 'KeyC' : 'AltLeft';
        input.pressVirtualKey(dodgeCode);
      },
      () => input.releaseVirtualKey(dodgeCode),
    );
    this.potionBtn = key('Potion', 'potion', 'KeyQ');
    this.crouchBtn = key('Crouch', 'crouch', 'KeyC');
    // The stick says which special attack (PC: quick key taps before the click).
    this.specialBtn = hold(
      'Special',
      'special',
      () => {
        does.special();
        input.pressVirtualMouse(0);
      },
      () => input.releaseVirtualMouse(0),
    );
    this.interactBtn = key('Use', 'interact hidden', 'KeyE');

    const items = document.createElement('div');
    items.className = 'touch-items';
    const item = (label: string, action: () => void): HTMLButtonElement => {
      const btn = this.makeButton(label, 'small hidden');
      btn.addEventListener('click', action);
      items.appendChild(btn);
      return btn;
    };
    this.bowBtn = item('Bow', () => does.bow());
    this.arrowsBtn = item('Arrows', () => this.sendHotkey('KeyB'));
    this.crystalBtn = item('Use item', () => this.sendHotkey('KeyF'));
    this.nextBtn = item('Next item', () => this.sendHotkey('KeyX'));
    this.powerBtn = item('Blade power', () => this.sendHotkey('KeyG'));

    const menu = document.createElement('div');
    menu.className = 'touch-menu';
    const tap = (label: string, action: () => void): HTMLButtonElement => {
      const btn = this.makeButton(label, 'small');
      btn.addEventListener('click', action);
      menu.appendChild(btn);
      return btn;
    };
    tap('Menu', () => this.sendHotkey('KeyL'));
    this.callBtn = tap('Arokh', () => this.sendHotkey('KeyT'));
    this.weaponBtn = tap('Weapon', () => this.sendHotkey('KeyV'));
    this.pocketBtn = tap('Pocket', () => this.sendHotkey('KeyI'));
    tap('Map', () => this.sendHotkey('KeyM'));
    tap('Goals', () => this.sendHotkey('KeyJ'));
    tap('Sound', () => this.sendHotkey('KeyN'));
    tap('Quality', () => does.nextQuality());
    tap('FPS', () => this.sendHotkey('F3'));
    tap('Full', () => {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else {
        void enterFullscreenLandscape();
      }
    });

    this.skipBtn = this.makeButton('Skip', 'skip hidden');
    this.skipBtn.addEventListener('click', () => this.sendHotkey('Escape'));

    this.layer.append(actions, items, menu);
    root.append(this.layer, this.skipBtn);

    this.onReleaseAllBound = this.releaseAll.bind(this);
    window.addEventListener('blur', this.onReleaseAllBound);
    document.addEventListener('visibilitychange', this.onReleaseAllBound);
  }

  update(state: TouchState): void {
    const playable = !state.cutscene && !state.dead;
    if (this.layer.classList.contains('hidden') === playable) {
      this.layer.classList.toggle('hidden', !playable);
      if (!playable) {
        this.releaseAll();
      }
    }
    this.skipBtn.classList.toggle('hidden', !state.cutscene);
    this.interactBtn.classList.toggle('hidden', !state.canInteract);
    this.callBtn.classList.toggle('hidden', state.flight !== 'callable');
    const riding = state.flight === 'riding';
    const show = (btn: HTMLButtonElement, on: boolean): void => {
      btn.classList.toggle('hidden', !on);
    };
    show(this.crouchBtn, !riding && !state.swimming);
    show(this.specialBtn, !riding && !state.swimming && !state.bowHeld);
    show(this.potionBtn, !riding);
    show(this.pocketBtn, !riding);
    show(this.weaponBtn, !riding || state.breaths);
    show(this.bowBtn, !riding && state.hasBow);
    show(this.arrowsBtn, !riding && state.bowHeld && state.arrows);
    show(this.crystalBtn, !riding && state.crystals);
    show(this.nextBtn, !riding && state.crystals);
    show(this.powerBtn, !riding && state.bladePower);
    const attack = riding ? 'Fire' : state.bowHeld ? 'Shoot' : 'Attack';
    if (this.attackBtn.textContent !== attack) this.attackBtn.textContent = attack;
    const bow = state.bowHeld ? 'Blade' : 'Bow';
    if (this.bowBtn.textContent !== bow) this.bowBtn.textContent = bow;
    if (state.swimming !== this.swimming || riding !== this.riding) {
      this.swimming = state.swimming;
      this.riding = riding;
      this.jumpBtn.textContent = state.swimming || riding ? 'Up' : 'Jump';
      this.dodgeBtn.textContent = riding ? 'Down' : state.swimming ? 'Dive' : 'Dodge';
      this.blockBtn.textContent = riding ? 'Fire 2' : 'Block';
      this.weaponBtn.textContent = riding ? 'Breath' : 'Weapon';
    }
  }

  dispose(): void {
    this.releaseAll();
    window.removeEventListener('blur', this.onReleaseAllBound);
    document.removeEventListener('visibilitychange', this.onReleaseAllBound);
    this.layer.remove();
    this.skipBtn.remove();
    this.input.setTouchMode(false);
    document.documentElement.classList.remove('touch');
  }

  private makeButton(label: string, cls: string): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `touch-btn ${cls}`;
    btn.textContent = label;
    return btn;
  }

  /** Engine hotkeys listen on window, so they are sent as key events. */
  private sendHotkey(code: string): void {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code }));
  }

  private bindHold(btn: HTMLButtonElement, down: () => void, up: () => void): void {
    let pointer = -1;
    const release = (): void => {
      if (pointer !== -1) {
        pointer = -1;
        btn.classList.remove('active');
        up();
      }
    };
    this.releases.set(btn, release);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (pointer !== -1) {
        return;
      }
      pointer = e.pointerId;
      this.capture(btn, e.pointerId);
      btn.classList.add('active');
      down();
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId === pointer) {
        release();
      }
    };
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private bindStick(zone: HTMLElement): void {
    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.stickPointer !== -1) {
        return;
      }
      this.stickPointer = e.pointerId;
      this.capture(zone, e.pointerId);
      this.stickX = e.clientX;
      this.stickY = e.clientY;
      this.stick.style.left = `${e.clientX}px`;
      this.stick.style.top = `${e.clientY}px`;
      this.stick.classList.add('active');
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointer) {
        return;
      }
      const dx = e.clientX - this.stickX;
      const dy = e.clientY - this.stickY;
      const len = Math.hypot(dx, dy);
      const clamp = len > STICK_RADIUS ? STICK_RADIUS / len : 1;
      this.knob.style.transform = `translate(${dx * clamp}px, ${dy * clamp}px)`;
      const amount = Math.min(1, len / STICK_RADIUS);
      if (amount < STICK_DEADZONE) {
        this.input.setTouchMove(0, 0, false);
      } else {
        this.input.setTouchMove(dx / len, -dy / len, amount >= RUN_THRESHOLD);
      }
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId === this.stickPointer) {
        this.releaseStick();
      }
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private bindLook(zone: HTMLElement): void {
    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.lookPointer !== -1) {
        return;
      }
      this.lookPointer = e.pointerId;
      this.capture(zone, e.pointerId);
      this.lookX = e.clientX;
      this.lookY = e.clientY;
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointer) {
        return;
      }
      this.input.addTouchLook((e.clientX - this.lookX) * LOOK_SCALE, (e.clientY - this.lookY) * LOOK_SCALE);
      this.lookX = e.clientX;
      this.lookY = e.clientY;
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId === this.lookPointer) {
        this.lookPointer = -1;
      }
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private capture(el: HTMLElement, pointerId: number): void {
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // The pointer may already be gone.
    }
  }

  private releaseStick(): void {
    this.stickPointer = -1;
    this.stick.classList.remove('active');
    this.knob.style.transform = '';
    this.input.setTouchMove(0, 0, false);
  }

  private releaseAll(): void {
    this.releaseStick();
    this.lookPointer = -1;
    this.releases.forEach((release) => release());
  }
}
