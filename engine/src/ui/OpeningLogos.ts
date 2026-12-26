/**
 * The three logos before the title (owner, 25 Dec 2026): "replace psygnosus with claudenosis and sur* software with vibe software, owl should be
 * replaced with claude and S* software should be done in a style of typical ai generated picture"; "third logo: one similar to copilot (be creative)
 * and it's titeled copilotka"; "copilotka by microslop"; later that day: "Copilotka by Micromyagki", "replace claude through klod", "vibin' software"; "if the logos are animated or have fade in/away, try to overtake it".
 * Jokes, drawn here from scratch: no picture of the originals is used, and the credits page keeps the real makers.
 *
 * Movement and times are the original's, from its Intro Level (scenes "Intro 1", "Intro 2" and "Intro 3", the faders' fields and the clip "owl spin"):
 *  1  The ball comes from far away, tumbling, and stands at 3.85 s; from 4.07 s the card fades in round it over 4 s while its ring goes in 2.5 s;
 *     "presents" comes at 8.62 s in 1 s; a sparkle at 10.01 s; from 11.92 s the camera flies into the ball, which is gone at 14.23 s.
 *  2  Big soft pieces of the name drift by; "a" and "Production" slide in from both sides at 2.32 s, fade in 1 s, stay 2 s and go in 1 s; the logo turns
 *     from soft to sharp at 3.8 s; from 7.75 s the picture goes black in 2 s; the end is at 10.24 s.
 *  3  Like the DRAKAN title: it fades in over 2.5 s, stands, and flies to pieces 2.36 s after it began (the original: 7.48 and 9.84 s).
 * Any key, click or tap goes on to the next one.
 */
/** Rays of the spark: angle (degrees) and length, uneven as if drawn by hand. */
const RAYS: ReadonlyArray<[number, number]> = [
  [0, 47], [31, 43], [58, 48], [92, 44], [121, 47], [149, 42], [180, 48], [212, 44], [239, 47], [270, 43], [302, 48], [331, 44],
];

const spark = RAYS.map(([a, l]) => `<path transform="rotate(${a})" d="M-3.4 0 L-4.6 ${-l} Q0 ${-l - 4} 4.6 ${-l} L3.4 0 Z"/>`).join('');

const CARD = `<svg viewBox="0 0 256 256" role="img" aria-label="Klodenosis, made with Klod">
  <path fill-rule="evenodd" fill="#fff" d="M44 4 H212 A14 14 0 0 1 226 18 V238 A14 14 0 0 1 212 252 H44 A14 14 0 0 1 30 238 V18 A14 14 0 0 1 44 4 Z"/>
  <path d="M35 21 a12 12 0 0 1 12 -12 h162 a12 12 0 0 1 12 12 v163 h-186 z" fill="#5d2468"/>
  <path d="M35 188 h186 v47 a12 12 0 0 1 -12 12 h-162 a12 12 0 0 1 -12 -12 z" fill="#050505"/>
  <text x="128" y="221" text-anchor="middle" textLength="172" lengthAdjust="spacingAndGlyphs" fill="#fff" font-size="27" font-weight="800">KLODENOSIS</text>
  <text x="128" y="239" text-anchor="middle" fill="#cfcfcf" font-size="10" letter-spacing="1">made with Klod</text>
</svg>`;
const BALL = `<svg viewBox="0 0 256 256">
  <defs><radialGradient id="ol-sky" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#e6f7fc"/><stop offset=".55" stop-color="#5cb8dc"/><stop offset="1" stop-color="#14557f"/></radialGradient></defs>
  <circle cx="128" cy="97" r="73" fill="url(#ol-sky)" stroke="#0b2b40" stroke-width="3"/>
  <g transform="translate(128 97) scale(1.22)" fill="#d97757">${spark}</g>
</svg>`;
const RING = `<svg viewBox="0 0 256 256"><circle cx="128" cy="97" r="78" fill="none" stroke="#c9ccd1" stroke-width="8"/><circle cx="128" cy="97" r="80" fill="none" stroke="#fff" stroke-width="2"/></svg>`;

/** A four-pointed "AI" star. */
const star = (x: number, y: number, r: number, color: string, late: number): string =>
  `<path class="ol-twinkle" style="animation-delay:-${late}s" transform="translate(${x} ${y})" fill="${color}" d="M0 ${-r} Q${r * 0.12} ${-r * 0.12} ${r} 0 Q${r * 0.12} ${r * 0.12} 0 ${r} Q${-r * 0.12} ${r * 0.12} ${-r} 0 Q${-r * 0.12} ${-r * 0.12} 0 ${-r} Z"/>`;

/** Six fingers and a thumb, as such pictures like to have them. */
const FINGERS = [-58, -37, -15, 8, 31, 55].map((x, i) =>
  `<rect x="${x - 9}" y="${[-62, -84, -96, -98, -88, -68][i]}" width="19" height="${[76, 98, 110, 112, 102, 82][i]}" rx="9.5" transform="rotate(${x * 0.42} ${x} 20)"/>`).join('');

/** Everything a picture made by an AI "has to" have: violet into orange, a glowing ball, glossy letters, stars, a hand with a finger too many, letters
 *  that are almost letters. */
const VIBE = `<svg viewBox="0 0 384 256" role="img" aria-label="Vibin' Software">
  <defs>
    <linearGradient id="ol-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b0b4b"/><stop offset=".45" stop-color="#7a2bd6"/><stop offset=".75" stop-color="#ff5fa8"/><stop offset="1" stop-color="#ffb35c"/></linearGradient>
    <radialGradient id="ol-ball" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="#a6f6ff"/><stop offset=".65" stop-color="#4d7bff"/><stop offset="1" stop-color="#4313a3"/></radialGradient>
    <linearGradient id="ol-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".48" stop-color="#ffd6f4"/><stop offset=".52" stop-color="#ff8be0"/><stop offset="1" stop-color="#8be9ff"/></linearGradient>
    <linearGradient id="ol-skin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd9c4"/><stop offset="1" stop-color="#c46f9e"/></linearGradient>
    <filter id="ol-blur" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="9"/></filter>
    <clipPath id="ol-card"><rect width="384" height="256" rx="18"/></clipPath>
  </defs>
  <g clip-path="url(#ol-card)">
    <rect width="384" height="256" fill="url(#ol-bg)"/>
    <g fill="none" stroke="#7df9ff" stroke-opacity=".35"><path d="M-10 190 Q90 130 190 178 T400 140"/><path d="M-10 206 Q100 150 200 194 T400 160"/><path d="M-10 222 Q110 172 210 210 T400 180"/></g>
    <circle cx="192" cy="88" r="74" fill="#7df9ff" opacity=".55" filter="url(#ol-blur)"/>
    <g transform="translate(192 202)" fill="url(#ol-skin)" stroke="#8a3f7a" stroke-width="1.5">${FINGERS}<rect x="62" y="-26" width="22" height="66" rx="11" transform="rotate(48 72 10)"/><path d="M-66 6 Q-60 66 -36 90 H40 Q62 60 64 6 Q0 -14 -66 6 Z"/></g>
    <circle class="ol-float" cx="192" cy="76" r="47" fill="url(#ol-ball)"/>
    <ellipse class="ol-float" cx="176" cy="56" rx="17" ry="9" fill="#fff" opacity=".75" transform="rotate(-28 176 56)"/>
    <g text-anchor="middle" font-weight="900" style="paint-order:stroke" stroke-linejoin="round">
      <text x="192" y="176" font-size="72" letter-spacing="2" fill="#2a0b66" opacity=".7" filter="url(#ol-blur)">VIBIN'</text>
      <text x="192" y="172" font-size="72" letter-spacing="2" fill="url(#ol-gloss)" stroke="#3a0f86" stroke-width="7">VIBIN'</text>
      <text x="192" y="206" font-size="27" letter-spacing="9" fill="#fff" stroke="#3a0f86" stroke-width="5">SOFTWARE</text>
      <text x="192" y="231" font-size="9" letter-spacing="3" fill="#ffe9fb" opacity=".85" font-weight="600">EXPERIENCNG TH FUTVRE OF INOVATOIN</text>
    </g>
    ${star(58, 52, 20, '#fff', 0)}${star(322, 44, 26, '#fff7c2', 0.7)}${star(342, 112, 11, '#aef6ff', 1.3)}${star(38, 126, 10, '#ffd1f1', 1.8)}${star(92, 26, 8, '#fff', 0.4)}${star(280, 22, 9, '#fff', 1.1)}${star(350, 210, 15, '#fff', 2.1)}
  </g>
</svg>`;

/** A co-pilot of our own: goggles, a friendly face, bands of colour, and a pilotka (the folded side cap) on top. */
const PILOT = `<svg viewBox="0 0 384 256" role="img" aria-label="Copilotka by Micromyagki">
  <defs>
    <linearGradient id="ol-left" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stop-color="#37b7f5"/><stop offset=".55" stop-color="#2a6df0"/><stop offset="1" stop-color="#35c98a"/></linearGradient>
    <linearGradient id="ol-right" x1="1" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#b45cf0"/><stop offset=".5" stop-color="#f2559b"/><stop offset="1" stop-color="#ffb340"/></linearGradient>
    <linearGradient id="ol-cap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b9a58"/><stop offset="1" stop-color="#5d6b37"/></linearGradient>
  </defs>
  <g class="ol-nod">
    <path d="M192 62 H158 Q112 62 108 108 L104 138 Q100 178 146 178 H192 Z" fill="url(#ol-left)"/>
    <path d="M192 62 H226 Q272 62 276 108 L280 138 Q284 178 238 178 H192 Z" fill="url(#ol-right)"/>
    <rect x="124" y="92" width="136" height="50" rx="25" fill="#10131c"/>
    <rect x="131" y="98" width="56" height="38" rx="19" fill="#bff1ff"/><rect x="197" y="98" width="56" height="38" rx="19" fill="#ffe0f0"/>
    <g class="ol-blink" fill="#10131c"><rect x="154" y="105" width="10" height="24" rx="5"/><rect x="220" y="105" width="10" height="24" rx="5"/></g>
    <path d="M176 156 Q192 168 208 156" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
    <g transform="rotate(-9 192 60)">
      <path d="M112 66 Q150 14 204 12 Q250 20 272 62 Q190 46 112 66 Z" fill="url(#ol-cap)"/>
      <path d="M112 68 Q190 40 272 64 L268 82 Q190 60 116 86 Z" fill="#6f7e44" stroke="#4a562b" stroke-width="1.5"/>
      <path d="M150 34 Q196 26 244 34" fill="none" stroke="#4a562b" stroke-width="1.5"/>
      <g transform="translate(186 62) scale(.2)" fill="#d97757">${spark}</g>
    </g>
  </g>
</svg>`;

const STYLE = `.ol{position:fixed;inset:0;z-index:10000;background:#000;cursor:pointer;overflow:hidden;color:#fff;font-family:"Trebuchet MS","Segoe UI",Roboto,sans-serif;user-select:none}
.ol-stage{position:absolute;left:50%;top:50%;width:min(70vw,70vh);height:min(70vw,70vh);translate:-50% -50%;perspective:180vmin}
.ol-stage>*{position:absolute;inset:0;opacity:0}.ol svg{width:100%;height:100%;display:block}.ol svg text{font-family:inherit}
.ol-low{top:auto!important;bottom:-9%!important;text-align:center;letter-spacing:1.1em;text-indent:1.1em;font-size:min(3.4vw,3.4vh);color:#b9bcc4}
.ol-word{display:grid;place-items:center;font-size:min(6vw,6vh);color:#c9ccd6}
.ol-soft{display:grid;place-items:center;font-size:min(90vw,90vh);font-weight:900;color:#8f5bff;filter:blur(min(1vw,1vh));white-space:nowrap}
.ol-name{display:flex;justify-content:center;align-items:flex-end;font-weight:700;font-size:min(11vw,11vh)}.ol-by{display:flex;justify-content:center;align-items:flex-end;font-size:min(3vw,3vh);color:#c9ccd6;letter-spacing:.12em}
.ol-name span,.ol-by span{display:inline-block;white-space:pre;opacity:0}
.ol-float{animation:ol-float 1.8s ease-in-out infinite alternate}.ol-nod{animation:ol-nod 1.6s ease-in-out infinite alternate;transform-origin:192px 178px}
.ol-twinkle{animation:ol-twinkle 1.3s ease-in-out infinite alternate}.ol-blink{animation:ol-blink 2.6s infinite;transform-origin:192px 117px}
@keyframes ol-float{to{transform:translateY(-6px)}}@keyframes ol-nod{from{transform:rotate(-3deg)}to{transform:rotate(3deg)}}
@keyframes ol-twinkle{from{opacity:.35}to{opacity:1}}@keyframes ol-blink{0%,54%,62%,100%{transform:none}58%{transform:scaleY(.1)}}`;

/** [second, value]: a movement as the scenes have it, straight between its points. */
type Track = Array<[number, Keyframe]>;

function move(el: Element, track: Track): void {
  const from = track[0][0], to = track[track.length - 1][0];
  el.animate(track.map(([t, frame]) => ({ ...frame, offset: (t - from) / (to - from) })), { delay: from * 1000, duration: (to - from) * 1000, fill: 'both' });
}

function part(stage: HTMLElement, kind: string, html: string): HTMLElement {
  const el = document.createElement('div');
  el.className = kind;
  el.innerHTML = html;
  stage.appendChild(el);
  return el;
}

/** How the ball tumbles in (the turns of the original's clip, every third of a second): axis x y z, degrees. */
const TUMBLE: ReadonlyArray<[number, number, number, number]> = [
  [0.15, 0.95, -0.26, 123], [0.1, 0.98, -0.19, 127], [0, 1, 0.01, 139], [-0.05, 0.95, 0.29, 160], [0.02, 0.79, 0.61, 183], [0.25, 0.48, 0.84, 196],
  [0.52, 0.08, 0.85, 186], [0.7, -0.23, 0.67, 153], [0.8, -0.4, 0.45, 109], [0.84, -0.5, 0.28, 66], [0.85, -0.51, 0.11, 32], [0.86, -0.51, 0, 0],
];

/** The camera is 57.9 m from the ball at first and 16.6 m when both stand; then it flies into it. */
const farAway = (t: number): number => 16.6 / (57.9 - 41.3 * Math.min(1, t / 3.85));
const flyIn = (t: number): number => 1 / Math.max(0.02, 1 - (t - 11.92) / 2.07);

function klodenosis(stage: HTMLElement): number {
  const card = part(stage, 'ol-card', CARD), ball = part(stage, 'ol-ball', BALL), ring = part(stage, 'ol-ring', RING);
  const presents = part(stage, 'ol-low', 'PRESENTS'), glint = part(stage, 'ol-glint', `<svg viewBox="0 0 256 256">${star(166, 62, 26, '#fff', 0)}</svg>`);
  for (const el of [ball, ring]) {
    el.style.transformOrigin = '50% 37.9%'; // the ball's middle
    move(el, TUMBLE.map(([x, y, z, a], i): [number, Keyframe] => {
      const t = (i / (TUMBLE.length - 1)) * 3.85;
      return [t, { opacity: 1, transform: `scale(${farAway(t).toFixed(3)}) rotate3d(${x},${y},${z},${a}deg)` }];
    }));
  }
  ring.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 4060, duration: 2500, fill: 'forwards' });
  card.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 4070, duration: 4000, fill: 'both' });
  move(presents, [[8.62, { opacity: 0 }], [9.62, { opacity: 1 }], [13.38, { opacity: 1 }], [13.4, { opacity: 0 }]]);
  move(glint, [[10.01, { opacity: 0 }], [10.25, { opacity: 1 }], [10.9, { opacity: 0 }]]);
  stage.style.transformOrigin = '50% 37.9%';
  const fly: Track = [];
  for (let t = 11.92; t <= 13.95; t += 0.09) fly.push([t, { transform: `scale(${flyIn(t).toFixed(3)})`, opacity: 1 }]);
  fly.push([14.23, { transform: 'scale(50)', opacity: 0 }]);
  move(stage, fly);
  return 14.5;
}

function vibinSoftware(stage: HTMLElement): number {
  // From, to (in widths of the stage) and size of the soft pieces that drift by.
  const pieces: Array<[string, number, number, number, number, number, number]> = [
    ['V', 0.35, -0.9, 0.3, 1.1, 0.35, 10.1], ['b', 0.38, 1.3, 0.35, -1.0, 0.4, 6.2], ['i', 0.52, 0.1, -0.9, 0.2, 0.3, 4.1], ['N', 0.57, 0.6, -1.2, 0.7, 1.2, 10], ["VIBIN'", 0.48, 1.4, 0.05, -1.6, 0, 8.0],
  ];
  for (const [text, from, x0, y0, x1, y1, to] of pieces) {
    const el = part(stage, 'ol-soft', text), at = (x: number, y: number): string => `translate(${x * 100}%,${y * 100}%)`, mid = (from + to) / 2;
    move(el, [[from, { opacity: 0, transform: at(x0, y0) }], [mid, { opacity: 0.3, transform: at((x0 + x1) / 2, (y0 + y1) / 2) }], [to, { opacity: 0, transform: at(x1, y1) }]]);
  }
  const a = part(stage, 'ol-word', 'a'), production = part(stage, 'ol-word', 'Production');
  for (const [el, side, y] of [[a, -1, -44], [production, 1, 44]] as const) {
    move(el, [[2.32, { transform: `translate(${side * 70}%,${y}%)` }], [3.79, { transform: `translate(0,${y}%)` }]]);
    move(el, [[2.32, { opacity: 0 }], [3.32, { opacity: 1 }], [5.32, { opacity: 1 }], [6.32, { opacity: 0 }]]);
  }
  const logo = part(stage, 'ol-logo', VIBE);
  move(logo, [[3.8, { opacity: 0, filter: 'blur(22px)' }], [4.4, { opacity: 0.8, filter: 'blur(12px)' }], [5.5, { opacity: 1, filter: 'blur(0px)' }]]);
  stage.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 7750, duration: 2000, fill: 'forwards' });
  return 10.24;
}

/** Second of the third card at which the name bursts. */
const HIT = 3.6;

function copilotka(stage: HTMLElement): number {
  const STANDS = 2.6; // the title's fade in is 2.5 s
  const pilot = part(stage, 'ol-pilot', PILOT), name = part(stage, 'ol-name', ''), by = part(stage, 'ol-by', '');
  const letters = (el: HTMLElement, text: string): HTMLElement[] => [...text].map((c) => {
    const span = document.createElement('span');
    span.textContent = c;
    el.appendChild(span);
    return span;
  });
  name.style.bottom = '13%';
  by.style.bottom = '6%';
  for (const el of [name, by]) el.style.opacity = '1';
  const all = [...letters(name, 'Copilotka'), ...letters(by, 'by Micromyagki'), pilot];
  all.forEach((el, i) => {
    // Every piece its own way and turn, past the viewer, gone within half a second as the title's letters.
    const angle = i * 2.4, far = 90 + ((i * 37) % 60), gone = HIT + 0.33 + ((i * 7) % 5) * 0.05;
    move(el, [
      [0, { opacity: 0, transform: 'none' }], [2.5, { opacity: 1, transform: 'none' }], [STANDS, { opacity: 1, transform: 'none' }], [HIT, { opacity: 1, transform: 'none' }],
      [gone, { opacity: 1, transform: `translate(${(Math.cos(angle) * far).toFixed(0)}vmin,${(Math.sin(angle) * far).toFixed(0)}vmin) rotate(${((i % 2 ? 1 : -1) * (160 + i * 23)).toFixed(0)}deg) scale(4)` }],
      [gone + 0.05, { opacity: 0, transform: 'none' }],
    ]);
  });
  stage.animate([{ translate: '-50% -50%' }, { translate: '-49% -51.5%' }, { translate: '-51% -49%' }, { translate: '-50% -50%' }], { delay: HIT * 1000, duration: 260 });
  return HIT + 1;
}

/** What the original plays with its own three cards (Intro 1, Intro 2, and the blow that bursts the title in Intro 3): file and second. */
const CARD_SOUNDS: ReadonlyArray<readonly [file: string, at: number]> = [
  ['audio/original/psygnosis.wav', 0],
  ['audio/original/mysterion_8_st.wav', 0.285],
  ['audio/original/logobust_1.wav', HIT],
];
export const OPENING_SOUNDS = CARD_SOUNDS.map(([file]) => file);

/**
 * Browsers keep a page silent until its player has done something, so the opening would run without its sounds (owner, 25 Dec 2026: "intros have
 * no sound"). Ours, the original needs none: a line that waits for the first click or key. Not shown where sound is allowed at once.
 */
export async function askForSound(sounding: () => Promise<boolean>, root: HTMLElement = document.body): Promise<void> {
  const screen = document.createElement('div');
  screen.className = 'ol-ask';
  screen.textContent = 'Click or press any key';
  Object.assign(screen.style, {
    position: 'fixed', inset: '0', zIndex: '9999', display: 'grid', placeItems: 'center', background: '#000', color: '#b9ad94',
    font: '500 clamp(15px, 2.2vmin, 22px)/1.4 Georgia, serif', letterSpacing: '0.12em', cursor: 'pointer',
  });
  root.append(screen);
  try {
    for (;;) {
      await new Promise<void>((done) => {
        const go = (e: Event): void => {
          e.preventDefault();
          for (const type of ['keydown', 'pointerup']) window.removeEventListener(type, go, true);
          done();
        };
        for (const type of ['keydown', 'pointerup']) window.addEventListener(type, go, true);
      });
      // (Escape does not count for the browser: wait for the next one)
      if ((await sounding()) || navigator.userActivation?.hasBeenActive !== false) return;
    }
  } finally {
    screen.remove();
  }
}

/** `play` starts a sound and returns how to stop it: a card that is skipped takes its sound along. */
export async function playOpeningLogos(root: HTMLElement = document.body, play: (file: string) => () => void = () => () => undefined): Promise<void> {
  const screen = document.createElement('div');
  screen.className = 'ol';
  const style = document.createElement('style');
  style.textContent = STYLE;
  let next: () => void = () => undefined;
  const skip = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation(); // what comes next must not take the same key
    next();
  };
  window.addEventListener('keydown', skip, true);
  screen.addEventListener('pointerdown', skip);
  root.append(style, screen);
  try {
    for (const [i, logo] of [klodenosis, vibinSoftware, copilotka].entries()) {
      const stage = document.createElement('div');
      stage.className = 'ol-stage';
      screen.replaceChildren(stage);
      const seconds = logo(stage);
      const [file, at] = CARD_SOUNDS[i];
      let hush = (): void => undefined;
      const sound = setTimeout(() => { hush = play(file); }, at * 1000);
      await new Promise<void>((done) => {
        const timer = setTimeout(done, seconds * 1000);
        next = () => { clearTimeout(timer); clearTimeout(sound); hush(); done(); };
      });
    }
  } finally {
    window.removeEventListener('keydown', skip, true);
    screen.remove();
    style.remove();
  }
}

/** Words over the beginning of the title scene ("Geralt Pictures Presents", Options): in and out in 1 s each, as the original's "presents". Returns how to take them away. */
export function showTitleWords(words: string, root: HTMLElement = document.body): () => void {
  if (!words.trim()) return () => undefined;
  const el = document.createElement('div');
  el.className = 'title-words';
  el.textContent = words;
  root.appendChild(el);
  el.animate([{ opacity: 0, offset: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0, offset: 1 }], { delay: 1200, duration: 5000, fill: 'both' });
  return () => el.remove();
}
