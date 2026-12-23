/** Feeds level_tool good and broken bundles and checks what it says. Run: node scripts/level_tool_test.ts */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LevelData } from '../src/core/types.ts';
import { newStage, validateBundle } from './level_tool.ts';

const tmp = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../pipeline/tmp');
fs.mkdirSync(tmp, { recursive: true });
const bundle = fs.mkdtempSync(path.join(tmp, 'level_tool_test_'));
newStage(bundle, 'stage_b');
newStage(bundle, 'stage_a', 'stage_b');
const file = path.join(bundle, 'levels/stage_a/level.json');
const good = fs.readFileSync(file, 'utf8');
type Loose = LevelData & Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** [what is wrong, how, what the report must say, severity] */
const CASES: [string, (l: Loose) => unknown, string, ('error' | 'warning')?][] = [
  ['missing required field', (l) => delete (l as Partial<Loose>).spawns, 'spawns: is missing'],
  ['missing player spawn', (l) => delete (l.spawns as Partial<Loose['spawns']>).player, 'spawns.player: is missing'],
  ['wrong field type', (l) => ((l as Loose).chunks[0].collision = 'yes' as never), 'must be boolean, is string'],
  ['short position', (l) => ((l.spawns.player.position as number[]).length = 2), 'needs at least 3 item(s)'],
  ['unknown entity type', (l) => (l.entities[0].type = 'thing' as never), 'is "thing"; allowed:'],
  ['id is not the folder', (l) => (l.id = 'other'), 'but the file is in levels/stage_a/'],
  ['same entity id twice', (l) => (l.entities[1].id = l.entities[0].id), 'is already used by entities[0]'],
  ['exit to an unknown stage', (l) => (l.entities[1].params.targetLevel = 'stage_x'), 'stage "stage_x" is not in the manifest'],
  ['exit without targetLevel', (l) => delete l.entities[1].params.targetLevel, 'params.targetLevel: is missing'],
  ['exit to an unknown spawn point', (l) => (l.entities[1].params.targetSpawn = 'side'), 'has no spawns.points.side'],
  ['exit with an unknown trigger', (l) => (l.entities[1].params.triggeredBy = ['nothing']), 'no entity "nothing"'],
  ['exit nothing leads to', (l) => (l.entities[1].params.triggeredBy = []), 'nothing takes this exit', 'warning'],
  ['spawn outside the bounds', (l) => (l.spawns.player.position = [90, 0, 0]), "outside every solid chunk's bounds"],
  ['spawn over nothing', (l) => {
    l.chunks[0].bounds[1][0] = 99;
    l.spawns.player.position = [90, 0, 0];
  }, 'spawns.player: has no ground below it'],
  ['spawn high in the air', (l) => (l.spawns.player.position = [0, 9, 0]), 'm above the ground', 'warning'],
  ['missing geometry file', (l) => (l.chunks[0].mesh = 'levels/stage_a/none.glb'), '"levels/stage_a/none.glb" is missing'],
  ['geometry that is no GLB', (l) => (l.chunks[0].mesh = 'levels/stage_a/level.json'), 'is not a GLB file'],
  ['upper case in a path', (l) => (l.chunks[0].mesh = 'levels/stage_a/World.glb'), 'does not match'],
  ['bounds the wrong way round', (l) => l.chunks[0].bounds.reverse(), 'minimum x is above its maximum'],
  ['bounds smaller than the geometry', (l) => (l.chunks[0].bounds[1][0] = 5), 'smaller than the geometry', 'warning'],
  ['missing required asset', (l) => (l.requiredAssets = ['models/none.glb']), 'requiredAssets[0]: "models/none.glb" is missing'],
  ['nothing solid', (l) => (l.chunks[0].collision = false), 'nothing to stand on'],
];

let failed = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  (${detail})`}`);
};
const said = (): { text: string; severity: string }[] =>
  [...validateBundle(bundle).values()].flat().map((d) => ({ text: `${d.path}: ${d.message}`, severity: d.severity }));
const show = (): string => said().map((d) => `${d.severity}: ${d.text}`).join(' | ') || 'nothing';

check('a new pair of stages is valid', said().length === 0, show());
for (const [name, change, expected, severity = 'error'] of CASES) {
  const level = JSON.parse(good) as Loose;
  change(level);
  fs.writeFileSync(file, JSON.stringify(level));
  check(`${severity}: ${name}`, said().some((d) => d.severity === severity && d.text.includes(expected)), show());
}
fs.writeFileSync(file, good.slice(0, 300));
check('error: malformed JSON', said().some((d) => d.text.includes('is not valid JSON')), show());
fs.writeFileSync(file, good);
let refused = '';
try {
  newStage(bundle, 'stage_a');
} catch (err) {
  refused = (err as Error).message;
}
check('new never overwrites a stage', refused.includes('already there') && fs.readFileSync(file, 'utf8') === good, refused);

fs.rmSync(bundle, { recursive: true, force: true }); // the folder made above
console.log(`${CASES.length + 3 - failed}/${CASES.length + 3} passed`);
process.exitCode = failed ? 1 : 0;
