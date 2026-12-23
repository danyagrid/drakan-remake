/**
 * Headless collision course: the real CollisionWorld against simple test geometry, no browser and no game page.
 *
 *     npm --prefix engine run test:collision
 *
 * The game always moves her in steps of 1/60 s (core FixedLoop), so every case must pass at 60 Hz from eight starting
 * distances. 30 Hz, 144 Hz and uneven steps never happen in the game; differences there are printed as notes only.
 */
import * as THREE from 'three';
import { CollisionWorld, type CapsuleResolution } from '../src/world/CollisionWorld';
import { CAPSULE_HEIGHT, CAPSULE_RADIUS, MAX_STEP_HEIGHT } from '../src/modes/onfoot/rynnBody';

const RUN = 4.4; // Run Speed 1.1 lu/s
const WALK = 1.6; // Walk Speed 0.4 lu/s
const GRAVITY = 20;
interface Pace { name: string; frame: (i: number) => number; startZ: number; counts: boolean }
const PACES: Pace[] = [
  ...Array.from({ length: 8 }, (_, k) => ({ name: `60 Hz from ${(k * 0.01).toFixed(2)}`, frame: () => 1 / 60, startZ: k * 0.01, counts: true })),
  { name: '30 Hz', frame: () => 1 / 30, startZ: 0, counts: false },
  { name: '144 Hz', frame: () => 1 / 144, startZ: 0, counts: false },
  { name: 'uneven', frame: (i) => [0.007, 0.05, 0.016, 0.033, 0.011][i % 5], startZ: 0, counts: false },
];
let current = PACES[0];

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0));
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return mesh;
};
const floor = (): THREE.Mesh => box(-5, -1, -5, 5, 0, 40);
/** A slope of the given angle, rising from z = 2. */
const ramp = (degrees: number): THREE.Mesh => {
  const mesh = box(-5, -0.5, 0, 5, 0, 20);
  mesh.geometry.translate(0, -0.25, 10);
  mesh.position.set(0, 0, 2);
  mesh.rotation.x = -THREE.MathUtils.degToRad(degrees);
  return mesh;
};

interface Walk { y: number; z: number; top: number; airFrames: number; landings: number }

const walk = (parts: THREE.Mesh[], speed: number, frame: (i: number) => number, seconds: number, startY = 0): Walk => {
  const world = new CollisionWorld();
  parts.forEach((mesh, i) => {
    mesh.updateMatrixWorld(true);
    world.addChunk(`part_${i}`, mesh);
  });
  const feet = new THREE.Vector3(0, startY, current.startZ);
  const velocity = new THREE.Vector3();
  const result: CapsuleResolution = { grounded: true, hitWall: false, hitCeiling: false, groundNormal: new THREE.Vector3(0, 1, 0) };
  const out: Walk = { y: 0, z: 0, top: startY, airFrames: 0, landings: 0 };
  let grounded = true;
  let offGround = 0;
  for (let i = 0, t = 0; t < seconds; i += 1) {
    const dt = frame(i);
    t += dt;
    // As OnFootMode: she speeds up at 18 per second on the ground and 7 in the air.
    const blend = Math.min(1, (grounded ? 18 : 7) * dt);
    velocity.x -= velocity.x * blend;
    velocity.z += (speed - velocity.z) * blend;
    velocity.y -= GRAVITY * dt;
    offGround = grounded ? 0 : offGround + dt;
    const onStairs = grounded || (offGround < 0.1 && velocity.y <= 0.1); // coyote time
    feet.addScaledVector(velocity, dt);
    world.resolveCapsule(feet, velocity, CAPSULE_RADIUS, CAPSULE_HEIGHT, MAX_STEP_HEIGHT, onStairs, result);
    if (!grounded && result.grounded) out.landings += 1;
    grounded = result.grounded;
    if (!grounded) out.airFrames += 1;
    out.top = Math.max(out.top, feet.y);
  }
  out.y = feet.y;
  out.z = feet.z;
  world.clear();
  return out;
};

let passed = 0;
let failed = 0;
const check = (name: string, run: (frame: (i: number) => number) => Walk, ok: (w: Walk) => boolean): void => {
  const bad = PACES.map((pace) => {
    current = pace;
    return { pace, w: run(pace.frame) };
  }).filter(({ w }) => !ok(w));
  const fails = bad.some(({ pace }) => pace.counts);
  if (fails) failed += 1;
  else passed += 1;
  const detail = bad.map(({ pace, w }) => `${pace.name}: y ${w.y.toFixed(3)} z ${w.z.toFixed(2)} air ${w.airFrames} landings ${w.landings}`);
  console.log(`${fails ? 'FAIL' : 'ok  '} ${name}${bad.length ? ` (${fails ? '' : 'note: '}${detail.join('; ')})` : ''}`);
};
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.03;
const step = (h: number): THREE.Mesh[] => [floor(), box(-5, 0, 2, 5, h, 40)];

for (const [pace, speed] of [['run', RUN], ['walk', WALK]] as const) {
  // Rynn's limit in the original is 0.495 m (reverse-engineering/functions/player.md).
  for (const h of [0.1, 0.26, 0.35, 0.45, 0.49]) check(`${pace}: step ${h} m is climbed`, (f) => walk(step(h), speed, f, 3), (w) => near(w.y, h));
  for (const h of [0.51, 0.53, 0.55, 0.6, 0.8, 1.2]) check(`${pace}: step ${h} m blocks`, (f) => walk(step(h), speed, f, 3), (w) => near(w.y, 0) && w.z < 2);
  // The rises of the original's stair models: 0.26 to 0.35 m.
  for (const h of [0.26, 0.3, 0.35]) {
    const stairs = (): THREE.Mesh[] => [floor(), ...Array.from({ length: 10 }, (_, i) => box(-5, i * h, 2 + i * 0.3, 5, (i + 1) * h, 40))];
    check(`${pace}: ten stairs of ${h} m`, (f) => walk(stairs(), speed, f, 5), (w) => near(w.y, 10 * h));
  }
  check(`${pace}: 20 degree slope is walked`, (f) => walk([floor(), ramp(20)], speed, f, 2.5), (w) => w.z > 2.5 && near(w.y, (w.z - 2) * Math.tan(THREE.MathUtils.degToRad(20))));
  check(`${pace}: 70 degree slope is not`, (f) => walk([floor(), ramp(70)], speed, f, 3), (w) => w.top < 0.6);
  check(`${pace}: low bar blocks`, (f) => walk([floor(), box(-5, 1.0, 2, 5, 3, 3)], speed, f, 3), (w) => w.z < 2);
  check(`${pace}: step under a low ceiling blocks`, (f) => walk([...step(0.4), box(-5, 1.8, 1, 5, 3, 40)], speed, f, 3), (w) => w.z < 2.1 && w.y < 0.1);
}
check('0.15 m ledge down: no air time', (f) => walk([box(-5, -1, -5, 5, 0.15, 2), box(-5, -1, 2, 5, 0, 40)], RUN, f, 1.5, 0.15), (w) => near(w.y, 0) && w.airFrames === 0);
check('3 m drop: lands once', (f) => walk([box(-5, -1, -5, 5, 3, 2), box(-5, -1, 2, 5, 0, 40)], RUN, f, 2, 3), (w) => near(w.y, 0) && w.landings === 1);

console.log(`${passed} of ${passed + failed} passed (step limit ${MAX_STEP_HEIGHT} m)`);
if (failed) process.exitCode = 1;
