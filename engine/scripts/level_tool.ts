/**
 * Checks and scaffolds level bundles. See docs/LEVEL_AUTHORING.md.
 *
 *   node scripts/level_tool.ts validate <bundle folder | level.json> [--json]
 *   node scripts/level_tool.ts new <bundle folder> <stage id> [--exit-to <stage id>]
 *
 * validate runs the engine's own checks (src/level/validateLevel.ts, level.schema.json) and then opens the geometry:
 * files that are missing or unreadable, wrong bounds, spawns without ground or inside a wall. Exit code 1 on errors.
 * new writes level.json and a flat floor world.glb, and adds the stage to manifest.json. It never overwrites a level.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import type { EntityDef, LevelData } from '../src/core/types.ts';
import { checkSchema, formatDiagnostic, validateArrival, validateLevel, type Diagnostic, type Schema } from '../src/level/validateLevel.ts';
import { CollisionWorld, type CapsuleResolution } from '../src/world/CollisionWorld.ts';
import { readGlb, writeBlocksGlb } from './lib/glb.ts';

const schema = JSON.parse(fs.readFileSync(new URL('../src/level/level.schema.json', import.meta.url), 'utf8')) as Schema;
const ID = /^[a-z0-9_]+$/;
/** The player's capsule and how far a spawn may hang over the ground before it is called a fall. */
const [RADIUS, HEIGHT, MAX_SPAWN_DROP] = [0.35, 1.65, 3];

interface Manifest {
  defaultLevel: string;
  levels: string[];
  [key: string]: unknown;
}
export type Report = Map<string, Diagnostic[]>;

function readJson(file: string): { data: unknown; problem: string } {
  if (!fs.existsSync(file)) return { data: null, problem: 'is missing' };
  try {
    return { data: JSON.parse(fs.readFileSync(file, 'utf8')), problem: '' };
  } catch (err) {
    return { data: null, problem: `is not valid JSON: ${(err as Error).message}` };
  }
}

function checkGeometry(bundle: string, level: LevelData): Diagnostic[] {
  const out: Diagnostic[] = [];
  const add = (severity: Diagnostic['severity'], where: string, message: string): void => void out.push({ severity, path: where, message });
  const world = new CollisionWorld();
  level.chunks.forEach((chunk, i) => {
    const file = path.join(bundle, chunk.mesh);
    if (!fs.existsSync(file)) return add('error', `chunks[${i}].mesh`, `"${chunk.mesh}" is missing`);
    try {
      const root = readGlb(fs.readFileSync(file));
      const box = new THREE.Box3().setFromObject(root);
      if (box.isEmpty()) return add('error', `chunks[${i}].mesh`, `"${chunk.mesh}" holds no triangles`);
      const given = new THREE.Box3(new THREE.Vector3(...chunk.bounds[0]), new THREE.Vector3(...chunk.bounds[1])).expandByScalar(0.1);
      if (!given.containsBox(box)) {
        const show = (v: THREE.Vector3): string => `[${v.toArray().map((n) => n.toFixed(1)).join(', ')}]`;
        add('warning', `chunks[${i}].bounds`, `is smaller than the geometry, which spans ${show(box.min)} to ${show(box.max)}`);
      }
      if (chunk.collision) world.addChunk(chunk.id, root);
    } catch (err) {
      add('error', `chunks[${i}].mesh`, `"${chunk.mesh}" ${(err as Error).message}`);
    }
  });
  if (out.some((d) => d.severity === 'error')) return out;

  const hit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
  const resolved: CapsuleResolution = { grounded: false, hitWall: false, hitCeiling: false, slideContact: false, groundNormal: new THREE.Vector3() };
  const checkSpawn = (position: number[], where: string): void => {
    const feet = new THREE.Vector3(...(position as [number, number, number]));
    world.raycast(feet.clone().setY(feet.y + 0.5), new THREE.Vector3(0, -1, 0), 500, hit);
    const wet = level.waterVolumes.some(({ bounds: [lo, hi] }) =>
      feet.x >= lo[0] && feet.x <= hi[0] && feet.z >= lo[2] && feet.z <= hi[2] && feet.y >= lo[1] - 0.5);
    if (!hit.hit) return wet ? undefined : add('error', where, 'has no ground below it');
    const drop = feet.y - hit.point.y;
    if (drop > MAX_SPAWN_DROP && !wet) add('warning', where, `is ${drop.toFixed(1)} m above the ground`);
    const at = feet.clone();
    world.resolveCapsule(at, new THREE.Vector3(), RADIUS, HEIGHT, 0, false, resolved);
    if (Math.hypot(at.x - feet.x, at.z - feet.z) > 0.2) add('warning', where, 'is inside or against a wall: the player is pushed out');
  };
  checkSpawn(level.spawns.player.position, 'spawns.player');
  for (const [name, p] of Object.entries(level.spawns.points ?? {})) checkSpawn(p.position, `spawns.points.${name}`);

  (level.requiredAssets ?? []).forEach((asset, i) => {
    if (!fs.existsSync(path.join(bundle, asset))) add('error', `requiredAssets[${i}]`, `"${asset}" is missing`);
  });
  const models = new Set<string>();
  level.entities.forEach((e, i) => {
    if (!e.model || models.has(e.model)) return;
    models.add(e.model);
    if (!fs.existsSync(path.join(bundle, e.model))) add('warning', `entities[${i}].model`, `"${e.model}" is missing: a placeholder is shown`);
  });
  return out;
}

/** Every stage of a bundle, or the one in `only`. Keys are file paths inside the bundle. */
export function validateBundle(bundle: string, only?: string): Report {
  const report: Report = new Map();
  const { data, problem } = readJson(path.join(bundle, 'manifest.json'));
  const manifest = data as Partial<Manifest> | null;
  const problems: Diagnostic[] = [];
  report.set('manifest.json', problems);
  const fail = (where: string, message: string): void => void problems.push({ severity: 'error', path: where, message });
  if (problem) fail('(file)', problem);
  const levels = Array.isArray(manifest?.levels) ? manifest.levels.filter((l) => typeof l === 'string') : [];
  if (!problem) {
    if (levels.length === 0) fail('levels', 'must list at least one stage id');
    levels.forEach((l, i) => ID.test(l) || fail(`levels[${i}]`, `"${l}" is not a stage id (a-z, 0-9, _)`));
    if (!levels.includes(String(manifest?.defaultLevel))) fail('defaultLevel', `"${String(manifest?.defaultLevel)}" is not in levels`);
  }

  const good = new Map<string, LevelData>();
  for (const id of only ? [only] : levels.filter((l) => ID.test(l))) {
    const file = `levels/${id}/level.json`;
    const read = readJson(path.join(bundle, file));
    const found: Diagnostic[] = read.problem
      ? [{ severity: 'error', path: '(file)', message: read.problem }]
      : validateLevel(read.data, schema, { folder: id, levelIds: levels.length > 0 ? levels : undefined });
    report.set(file, found);
    if (read.problem || checkSchema(read.data, schema, schema).length > 0) continue;
    found.push(...checkGeometry(bundle, read.data as LevelData));
    good.set(id, read.data as LevelData);
  }
  for (const [id, level] of good) {
    for (const portal of level.entities.filter((e: EntityDef) => e.type === 'zone_portal')) {
      const target = String(portal.params.targetLevel);
      let there = good.get(target);
      if (!there && only) {
        const read = readJson(path.join(bundle, `levels/${target}/level.json`));
        if (!read.problem && checkSchema(read.data, schema, schema).length === 0) there = read.data as LevelData;
      }
      if (there) report.get(`levels/${id}/level.json`)!.push(...validateArrival(portal, id, there));
    }
  }
  return report;
}

export function printReport(report: Report): boolean {
  let [errors, warnings] = [0, 0];
  for (const [file, list] of report) {
    for (const d of list) {
      if (d.severity === 'error') errors += 1;
      else warnings += 1;
      console.log(formatDiagnostic(file, d));
    }
  }
  console.log(`${report.size - 1} stage(s) checked: ${errors} error(s), ${warnings} warning(s)`);
  return errors === 0;
}

function entity(id: string, type: EntityDef['type'], position: [number, number, number], params: Record<string, unknown>): EntityDef {
  return { id, type, position, rotation: [0, 0, 0], scale: [1, 1, 1], model: null, params };
}

/** An empty stage: a flat 40 x 40 m floor, and with `exitTo` a way out 15 m ahead of the spawn. */
export function newStage(bundle: string, id: string, exitTo?: string): void {
  for (const x of [id, exitTo]) if (x !== undefined && !ID.test(x)) throw new Error(`"${x}" is not a stage id (a-z, 0-9, _)`);
  const folder = path.join(bundle, 'levels', id);
  if (fs.existsSync(folder)) throw new Error(`${folder} is already there: nothing was changed`);
  const manifestFile = path.join(bundle, 'manifest.json');
  let manifest: Manifest = { contractVersion: '1.3', exportVersion: 1, defaultLevel: id, levels: [], fallbacks: {}, stats: {}, files: [] };
  if (fs.existsSync(manifestFile)) {
    const { data, problem } = readJson(manifestFile);
    if (problem || !Array.isArray((data as Manifest | null)?.levels)) throw new Error(`${manifestFile} ${problem || 'has no levels list'}: nothing was changed`);
    manifest = data as Manifest;
  }
  const level = {
    schemaVersion: 1,
    id,
    displayName: id,
    modesAllowed: ['on_foot'],
    lighting: { timeOfDay: 'day', ambientColor: '#808080', fogColor: '#a0a0a0', fogNear: 60, fogFar: 200 },
    chunks: [{ id: 'main', mesh: `levels/${id}/world.glb`, collision: true, bounds: [[-20, -1, -20], [20, 0, 20]] }],
    spawns: { player: { position: [0, 0, 0], rotationY: 0 }, points: {} },
    waterVolumes: [],
    entities: exitTo
      ? [
          entity('exit_trigger', 'trigger', [0, 0, -15], { box: { center: [0, 1, -15], half: [2, 1.5, 1], axes: [[1, 0], [0, 1]] }, event: 'exit', once: false }),
          entity('exit', 'zone_portal', [0, 0, -15], { targetLevel: exitTo, targetSpawn: 'player', triggeredBy: ['exit_trigger'] }),
        ]
      : [],
    requiredAssets: [],
  };
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'world.glb'), writeBlocksGlb([{ min: [-20, -1, -20], max: [20, 0, 20], surface: 'dirt' }]));
  fs.writeFileSync(path.join(folder, 'level.json'), `${JSON.stringify(level, null, 2)}\n`);
  if (!manifest.levels.includes(id)) manifest.levels.push(id);
  fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
}

function main(args: string[]): void {
  const json = args.includes('--json');
  const exitAt = args.indexOf('--exit-to');
  const exitTo = exitAt >= 0 ? args[exitAt + 1] : undefined;
  const [command, target, id] = args.filter((a, i) => !a.startsWith('--') && (exitAt < 0 || i !== exitAt + 1));
  if (command === 'validate' && target) {
    const file = path.resolve(target);
    // <bundle>/levels/<id>/level.json: that stage alone.
    const single = path.basename(file) === 'level.json';
    const report = single
      ? validateBundle(path.resolve(file, '../../..'), path.basename(path.dirname(file)))
      : validateBundle(file);
    if (json) console.log(JSON.stringify(Object.fromEntries(report), null, 2));
    const ok = json ? ![...report.values()].flat().some((d) => d.severity === 'error') : printReport(report);
    process.exitCode = ok ? 0 : 1;
  } else if (command === 'new' && target && id && (exitAt < 0 || exitTo)) {
    newStage(path.resolve(target), id, exitTo);
    console.log(`Wrote ${path.join(target, 'levels', id)} and added "${id}" to manifest.json`);
  } else {
    console.log('Usage:\n  level_tool.ts validate <bundle folder | level.json> [--json]\n  level_tool.ts new <bundle folder> <stage id> [--exit-to <stage id>]');
    process.exitCode = 2;
  }
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  }
}
