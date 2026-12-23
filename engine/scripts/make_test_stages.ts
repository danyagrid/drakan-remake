/**
 * Writes public/bundles/stage_test/: two unlabelled stages of plain boxes and ramps that touch every movement, contact
 * and handoff system once. Test data only. Run again after changing it: node scripts/make_test_stages.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EntityDef } from '../src/core/types.ts';
import { writeBlocksGlb, type Block } from './lib/glb.ts';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/bundles/stage_test');
type V = [number, number, number];

const write = (file: string, data: Buffer | object): void => {
  const full = path.join(OUT, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, Buffer.isBuffer(data) ? data : `${JSON.stringify(data, null, 2)}\n`);
};
const block = (min: V, max: V, surface: string, slope: Partial<Block> = {}): Block => ({ min, max, surface, ...slope });
const entity = (id: string, type: EntityDef['type'], position: V, params: Record<string, unknown>, model: string | null = null): EntityDef =>
  ({ id, type, position, rotation: [0, 0, 0], scale: [1, 1, 1], model, params });
const exitBox = (center: V, half: V) => ({ box: { center, half, axes: [[1, 0], [0, 1]] }, event: 'exit', once: false });

/** A short tick of filtered noise, one pitch per surface, so a run shows which surface was heard. */
function tick(pitch: number): Buffer {
  const [rate, samples] = [22050, 1500];
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  let seed = 1;
  for (let i = 0; i < samples; i += 1) {
    seed = (seed * 16807) % 2147483647;
    const value = (0.6 * Math.sin((2 * Math.PI * pitch * i) / rate) + 0.4 * (seed / 1073741823.5 - 1)) * Math.exp(-i / 250);
    wav.writeInt16LE(Math.round(value * 12000), 44 + i * 2);
  }
  return wav;
}

function stage(id: string, displayName: string, bounds: [V, V], blocks: Block[], spawns: object, entities: EntityDef[], requiredAssets: string[] = []): void {
  write(`levels/${id}/world.glb`, writeBlocksGlb(blocks));
  write(`levels/${id}/level.json`, {
    schemaVersion: 1, id, displayName, modesAllowed: ['on_foot'],
    lighting: { timeOfDay: 'day', ambientColor: '#808080', fogColor: '#a0a0a0', fogNear: 80, fogFar: 250 },
    chunks: [{ id: 'main', mesh: `levels/${id}/world.glb`, collision: true, bounds }],
    spawns, waterVolumes: [], entities, requiredAssets,
  });
}

const surfaces = { dirt: 160, stone: 320, wood: 240, gravel: 480 };
write('manifest.json', { contractVersion: '1.3', exportVersion: 1, defaultLevel: 'stage_1', levels: ['stage_1', 'stage_2'], fallbacks: {}, stats: {}, files: [] });
write('fx/fx.json', { surfaces: Object.fromEntries(Object.keys(surfaces).map((s) => [s, { rynnFootsteps: [`audio/step_${s}.wav`] }])) });
for (const [name, pitch] of Object.entries(surfaces)) write(`audio/step_${name}.wav`, tick(pitch));
write('models/block.glb', writeBlocksGlb([block([-0.75, 0, -0.75], [0.75, 1.5, 0.75], 'stone')]));

// Stage 1: a straight 8 m wide course along -z.
stage('stage_1', 'Stage 1', [[-5, -1, -64], [5, 4, 7]], [
  block([-4, -1, -63], [4, 0, 6], 'stone'),
  block([-5, -1, -64], [-4, 4, 7], 'stone'), block([4, -1, -64], [5, 4, 7], 'stone'), // side walls
  block([-4, -1, 6], [4, 4, 7], 'stone'), block([-4, -1, -64], [4, 4, -63], 'stone'), // end walls
  block([-4, 0, -6.6], [4, 0.3, -6], 'wood'), block([-4, 0, -7.2], [4, 0.6, -6.6], 'wood'), block([-4, 0, -12], [4, 0.9, -7.2], 'wood'), // steps
  block([-4, 0, -16], [4, 0.9, -12], 'wood', { topAtMinZ: 0, topAtMaxZ: 0.9 }), // ramp down
  block([-4, 0, -24], [4, 2, -18], 'stone', { topAtMinZ: 2, topAtMaxZ: 0 }), // ramp up
  block([-4, 0, -28], [4, 2, -24], 'stone'), // platform, 2 m drop at its end
  block([-4, 0, -40], [4, 0.05, -31], 'gravel'),
  block([-4, 0, -50.2], [-1.5, 4, -49.8], 'stone'), block([1.5, 0, -50.2], [4, 4, -49.8], 'stone'), // wall with a doorway
], { player: { position: [0, 0, 0], rotationY: 0 } }, [
  entity('weapon_1', 'pickup_weapon', [0, 0.05, -34], { weaponId: 'item_a' }),
  entity('potion_1', 'pickup_potion', [0, 0.05, -36], { healAmount: 25 }),
  entity('key_1', 'pickup_key', [0, 0.05, -38], { keyId: 'key_1', label: 'Key 1' }),
  entity('block_1', 'prop_static', [0, 0, -44], { collidable: true }, 'models/block.glb'),
  entity('door_1', 'door', [0, 0, -50], { locked: true, requiresKey: 'key_1', openOffset: [0, 3.6, 0] }),
  entity('exit_1_trigger', 'trigger', [0, 0, -58], exitBox([0, 1, -58], [4, 2, 0.5])),
  entity('exit_1', 'zone_portal', [0, 0, -58], { targetLevel: 'stage_2', targetSpawn: 'entry', triggeredBy: ['exit_1_trigger'], keepVelocity: true }),
  entity('arrival_1', 'zone_portal', [0, 0, 2], { targetLevel: 'stage_2', targetSpawn: 'player', triggeredBy: [], keepPosition: true }),
], ['models/block.glb']);

// Stage 2: another place and another facing, so an arrival at the wrong spawn shows.
stage('stage_2', 'Stage 2', [[-16, -1, -11], [16, 4, 11]], [
  block([-15, -1, -10], [15, 0, 10], 'gravel'),
  block([-16, -1, -11], [-15, 4, 11], 'stone'), block([15, -1, -11], [16, 4, 11], 'stone'),
  block([-15, -1, -11], [15, 4, -10], 'stone'), block([-15, -1, 10], [15, 4, 11], 'stone'),
  block([-4, 0, -10], [0, 0.4, 10], 'wood'), // one step up, one down
], { player: { position: [0, 0.4, 8], rotationY: 0 }, points: { entry: { position: [11, 0, 0], rotationY: Math.PI / 2 } } }, [
  entity('exit_2_trigger', 'trigger', [-12, 0, 0], exitBox([-12, 1, 0], [0.5, 2, 3])),
  entity('exit_2', 'zone_portal', [-12, 0, 0], { targetLevel: 'stage_1', triggeredBy: ['exit_2_trigger'], keepPosition: true }),
]);

/** What the automatic run does in each stage; see src/dev/LevelCheck.ts. */
write('check.json', {
  stage_1: [
    { to: [0, -9], y: 0.9, name: 'step-up: three 0.3 m steps', surface: 'stone' },
    { to: [0, -17], y: 0, name: 'ground following down a ramp', surface: 'wood', airborneMax: 0.05 },
    { to: [0, -26], y: 2, name: 'ground following up a ramp' },
    { to: [0, -33], y: 0.05, name: 'falling 2 m and landing', landed: true },
    { jump: true, name: 'jump and landing' },
    { use: 'weapon_1', name: 'weapon pickup' },
    { use: 'potion_1', name: 'potion pickup' },
    { use: 'key_1', name: 'key pickup' },
    { to: [0, -32] },
    { to: [0, -39], y: 0.05, name: 'footsteps on another surface', surface: 'gravel' },
    { blocked: [0, -44], name: 'solid object stops the player' },
    { to: [2.8, -42], name: 'round the object' },
    { to: [2.8, -46.5], name: 'past the object' },
    { to: [0, -47], name: 'back to the middle' },
    { use: 'door_1', name: 'locked door opens with the key' },
    { to: [0, -52], y: 0, name: 'through the door' },
    { hp: 63 },
  ],
  stage_2: [
    { to: [-2, 0], y: 0.4, name: 'step-up after the handoff', surface: 'gravel' },
    { to: [-6, 0], y: 0, name: 'step down after the handoff', surface: 'wood' },
    { jump: true, name: 'jump and landing after the handoff' },
  ],
});
console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
