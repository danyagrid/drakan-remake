/**
 * Collision test course (headless): drives the engine's real CollisionWorld the way OnFootMode does, over simple
 * original test geometry (boxes, ramps, ledges), and checks step-up, ground following, falling, landing, walls,
 * slopes and surface names. No game data is used.
 *
 * Run (Node 22.6+ strips the TypeScript types): node engine/scripts/collision_course.ts [--json]
 * Exit code 0 = every case passed. Each case runs at three frame-time patterns (60 Hz, 30 Hz, uneven 7-50 ms).
 *
 * Expected values come from engine/src/world/CollisionWorld.ts and OnFootMode.ts (Rynn's capsule 0.35 x 1.65 m,
 * step limit 0.52 m: an engine estimate; ground follow 110 wu = 0.215 m and landing 105 wu = 0.205 m from
 * dragon.rfl; walkable normal y 0.47 from dragon.rfl). See reverse-engineering/functions/player.md.
 */
import * as THREE from 'three';
import { CollisionWorld, type CapsuleResolution } from '../src/world/CollisionWorld.ts';

const RADIUS = 0.35;
const HEIGHT = 1.65;
const MAX_STEP = 0.52;
const RUN = 4.4;
const WALK = 1.6;
const GRAVITY = 20;
const COYOTE = 0.1;
const FOLLOW_M = (110 / 2048) * 4;

type Box = { size: [number, number, number]; at: [number, number, number]; surface?: string; rotZ?: number };
interface Case {
  name: string;
  boxes: Box[];
  start?: [number, number, number];
  speed?: number;
  seconds?: number;
  /** Returns '' when the run passed, else the reason. */
  check: (r: RunResult) => string;
}
interface RunResult {
  x: number;
  y: number;
  maxY: number;
  minY: number;
  grounded: boolean;
  airFrames: number;
  maxAirTime: number;
  landings: number;
  maxImpact: number;
  wallFrames: number;
  /** Largest upward jump of the feet in one frame (m). */
  maxRise: number;
}

function ground(surface = 'dirt'): Box {
  return { size: [60, 1, 20], at: [10, -0.5, 0], surface };
}

function build(boxes: Box[]): CollisionWorld {
  const root = new THREE.Group();
  for (const b of boxes) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...b.size), new THREE.MeshBasicMaterial());
    mesh.position.set(...b.at);
    if (b.rotZ) mesh.rotation.z = b.rotZ;
    if (b.surface) (mesh.material as THREE.Material).userData.surface = b.surface;
    root.add(mesh);
  }
  const world = new CollisionWorld();
  world.addChunk('course', root);
  return world;
}

function frameTimes(pattern: string, seconds: number): number[] {
  const out: number[] = [];
  let t = 0;
  let seed = 12345;
  while (t < seconds) {
    let dt = 1 / 60;
    if (pattern === '30hz') dt = 1 / 30;
    if (pattern === 'uneven') {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      dt = 0.007 + (seed / 0x7fffffff) * 0.043;
    }
    out.push(dt);
    t += dt;
  }
  return out;
}

/** OnFootMode's on-foot step, reduced to movement along +x (no input smoothing beyond its blend). */
function run(c: Case, pattern: string): RunResult {
  const world = build(c.boxes);
  const feet = new THREE.Vector3(...(c.start ?? [0, 0, 0]));
  const vel = new THREE.Vector3();
  const res: CapsuleResolution = { grounded: false, hitWall: false, hitCeiling: false, groundNormal: new THREE.Vector3() };
  let grounded = false;
  let slide = false;
  let coyote = 0;
  let air = 0;
  const r: RunResult = { x: 0, y: 0, maxY: -1e9, minY: 1e9, grounded: false, airFrames: 0, maxAirTime: 0, landings: 0, maxImpact: 0, wallFrames: 0, maxRise: 0 };
  const speed = c.speed ?? RUN;
  for (const dt of frameTimes(pattern, c.seconds ?? 3)) {
    const blend = Math.min(1, (grounded ? 18 : 7) * dt);
    vel.x += (speed - vel.x) * blend;
    vel.z += (0 - vel.z) * blend;
    vel.y -= GRAVITY * dt;
    coyote = grounded ? COYOTE : Math.max(0, coyote - dt);
    const stairGrounded = grounded || (coyote > 0 && vel.y <= 0.1);
    const wasTouching = grounded || slide;
    const impact = vel.length();
    const before = feet.y;
    feet.addScaledVector(vel, dt);
    world.resolveCapsule(feet, vel, RADIUS, HEIGHT, MAX_STEP, stairGrounded || slide, res);
    grounded = res.grounded;
    slide = !grounded && !!res.slideContact;
    if ((grounded || slide) && !wasTouching && air > 0.1) {
      r.landings += 1;
      r.maxImpact = Math.max(r.maxImpact, impact);
    }
    air = grounded || slide ? 0 : air + dt;
    r.maxAirTime = Math.max(r.maxAirTime, air);
    if (!grounded && !slide) r.airFrames += 1;
    if (res.hitWall) r.wallFrames += 1;
    r.maxRise = Math.max(r.maxRise, feet.y - before);
    r.maxY = Math.max(r.maxY, feet.y);
    r.minY = Math.min(r.minY, feet.y);
  }
  r.x = feet.x;
  r.y = feet.y;
  r.grounded = grounded;
  return r;
}

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const step = (h: number): Box => ({ size: [20, h, 4], at: [3 + 10, h / 2, 0] });

const CASES: Case[] = [
  { name: 'flat ground: runs on, stays grounded', boxes: [ground()], check: (r) =>
      r.x > 10 && near(r.y, 0, 0.01) && r.airFrames === 0 ? '' : `x ${r.x.toFixed(2)} y ${r.y.toFixed(3)} air ${r.airFrames}` },
  ...[0.1, 0.2, 0.3, 0.45, 0.5].map((h): Case => ({
    name: `step ${h} m: climbs onto it`, boxes: [ground(), step(h)], seconds: 1.2,
    check: (r) => r.x > 3.5 && near(r.y, h, 0.02) ? '' : `x ${r.x.toFixed(2)} y ${r.y.toFixed(3)}`,
  })),
  ...[0.6, 0.8, 1.2].map((h): Case => ({
    name: `step ${h} m: blocked, stays on the floor`, boxes: [ground(), step(h)], seconds: 1.5,
    check: (r) => r.x < 3 - RADIUS + 0.02 && near(r.y, 0, 0.02) && r.maxY < 0.05 ? '' : `x ${r.x.toFixed(2)} y ${r.y.toFixed(3)} maxY ${r.maxY.toFixed(3)}`,
  })),
  { name: 'staircase 8 x 0.2 m rise, 0.3 m tread: reaches the top', seconds: 3,
    boxes: [ground(), ...Array.from({ length: 8 }, (_, i): Box => ({ size: [0.3 * (8 - i), 0.2 * (i + 1), 4], at: [3 + 0.3 * i + (0.3 * (8 - i)) / 2, 0.1 * (i + 1), 0] })),
      { size: [30, 1.6, 4], at: [3 + 2.4 + 15, 0.8, 0] }],
    check: (r) => r.x > 6 && near(r.y, 1.6, 0.03) ? '' : `x ${r.x.toFixed(2)} y ${r.y.toFixed(3)}` },
  { name: 'staircase walking (1.6 m/s): reaches the top', seconds: 6, speed: WALK,
    boxes: [ground(), ...Array.from({ length: 8 }, (_, i): Box => ({ size: [0.3 * (8 - i), 0.2 * (i + 1), 4], at: [3 + 0.3 * i + (0.3 * (8 - i)) / 2, 0.1 * (i + 1), 0] })),
      { size: [30, 1.6, 4], at: [3 + 2.4 + 15, 0.8, 0] }],
    check: (r) => r.x > 6 && near(r.y, 1.6, 0.03) ? '' : `x ${r.x.toFixed(2)} y ${r.y.toFixed(3)}` },
  { name: 'platform 1.0 m from the side: blocked', boxes: [ground(), { size: [4, 1, 4], at: [5, 0.5, 0] }], seconds: 1.5,
    check: (r) => r.x < 3 - RADIUS + 0.02 && r.maxY < 0.05 ? '' : `x ${r.x.toFixed(2)} maxY ${r.maxY.toFixed(3)}` },
  { name: 'ledge 0.15 m down: follows the ground, no air time', boxes: [{ size: [4, 1, 4], at: [1, -0.5 + 0.15, 0] }, { size: [40, 1, 4], at: [20, -0.5, 0] }],
    start: [0, 0.15, 0], seconds: 1.2,
    check: (r) => r.x > 3.5 && near(r.y, 0, 0.02) && r.maxAirTime < 0.1 ? '' : `x ${r.x.toFixed(2)} y ${r.y.toFixed(3)} air ${r.maxAirTime.toFixed(3)} s` },
  { name: 'ledge 0.5 m down: short fall, lands on the lower floor', boxes: [{ size: [4, 1, 4], at: [1, -0.5 + 0.5, 0] }, { size: [40, 1, 4], at: [20, -0.5, 0] }],
    start: [0, 0.5, 0], seconds: 1.2,
    check: (r) => r.x > 3.5 && near(r.y, 0, 0.02) && r.grounded ? '' : `x ${r.x.toFixed(2)} y ${r.y.toFixed(3)} grounded ${r.grounded}` },
  { name: 'drop-off 3 m: falls, lands once', boxes: [{ size: [4, 1, 4], at: [1, 2.5, 0] }, { size: [40, 1, 4], at: [20, -0.5, 0] }],
    start: [0, 3, 0], seconds: 2,
    check: (r) => near(r.y, 0, 0.02) && r.grounded && r.landings === 1 && r.maxAirTime > 0.4 ? '' : `y ${r.y.toFixed(3)} landings ${r.landings} air ${r.maxAirTime.toFixed(2)}` },
  { name: 'slope 20 deg: walks up, stays grounded', boxes: [ground(), { size: [8, 0.4, 4], at: [6, Math.tan((20 * Math.PI) / 180) * 2 - 0.2, 0], rotZ: (20 * Math.PI) / 180 }], seconds: 1.5,
    check: (r) => r.x > 4 && r.y > 0.5 && r.airFrames < 4 ? '' : `x ${r.x.toFixed(2)} y ${r.y.toFixed(3)} air ${r.airFrames}` },
  { name: 'slope 70 deg: cannot run up it', boxes: [ground(), { size: [6, 0.4, 4], at: [4.3, 2.6, 0], rotZ: (70 * Math.PI) / 180 }], seconds: 1.5,
    check: (r) => r.maxY < 0.8 ? '' : `maxY ${r.maxY.toFixed(3)} x ${r.x.toFixed(2)}` },
  { name: 'low ceiling bar at 1.2 m: blocked (no squeezing under)', boxes: [ground(), { size: [0.4, 2, 4], at: [4, 1.2 + 1, 0] }], seconds: 1.5,
    check: (r) => r.x < 4 - 0.2 - RADIUS + 0.03 ? '' : `x ${r.x.toFixed(2)}` },
  { name: 'step 0.5 m under a 1.9 m ceiling: blocked by headroom', boxes: [ground(), step(0.5), { size: [2, 1, 4], at: [4, 1.9 + 0.5, 0] }], seconds: 1.5,
    check: (r) => r.maxY < 0.05 ? '' : `maxY ${r.maxY.toFixed(3)} x ${r.x.toFixed(2)}` },
  { name: 'step-up never lifts more than the step limit in one frame', boxes: [ground(), step(0.5)], seconds: 1.2,
    check: (r) => r.maxRise <= MAX_STEP + 0.06 ? '' : `rise ${r.maxRise.toFixed(3)}` },
];

function surfaceCase(): string {
  const world = build([{ size: [4, 1, 4], at: [0, -0.5, 0], surface: 'stone' }, { size: [4, 1, 4], at: [4, -0.5, 0], surface: 'wood' }]);
  const hit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  const down = new THREE.Vector3(0, -1, 0);
  world.raycast(new THREE.Vector3(0, 0.4, 0), down, 1.2, hit);
  const a = hit.surface;
  world.raycast(new THREE.Vector3(4, 0.4, 0), down, 1.2, hit);
  const b = hit.surface;
  return a === 'stone' && b === 'wood' ? '' : `read ${a} / ${b}`;
}

const json = process.argv.includes('--json');
const rows: { name: string; pattern: string; ok: boolean; why: string }[] = [];
for (const c of CASES) {
  for (const p of ['60hz', '30hz', 'uneven']) {
    const why = c.check(run(c, p));
    rows.push({ name: c.name, pattern: p, ok: why === '', why });
  }
}
const s = surfaceCase();
rows.push({ name: 'ground materials: surface name under each box', pattern: '-', ok: s === '', why: s });
const failed = rows.filter((r) => !r.ok);
if (json) console.log(JSON.stringify({ follow_m: FOLLOW_M, rows }, null, 1));
else {
  for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.pattern.padEnd(6)}  ${r.name}${r.ok ? '' : '  -> ' + r.why}`);
  console.log(`\n${rows.length - failed.length}/${rows.length} passed`);
}
process.exit(failed.length ? 1 : 0);
