/**
 * Checks a level definition: its shape against level.schema.json, then what a schema cannot say (references between
 * entities, bounds, spawns). No DOM, no three.js: the engine and scripts/level_tool.ts run this same code.
 */

export type Severity = 'error' | 'warning';

export interface Diagnostic {
  severity: Severity;
  /** Where in the file, as "entities[3].params.targetLevel". */
  path: string;
  message: string;
}

export interface LevelContext {
  /** The folder the file is in: must be its id. */
  folder?: string;
  /** Stage ids of the manifest, to check exits. */
  levelIds?: readonly string[];
}

export type Schema = { readonly [keyword: string]: unknown };

const NOTES = new Set(['$schema', '$id', '$defs', 'title', 'description']);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function typeOf(v: unknown): string {
  return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
}

function hasType(v: unknown, type: string): boolean {
  if (type === 'integer') return Number.isInteger(v);
  if (type === 'number') return typeof v === 'number' && Number.isFinite(v);
  return typeOf(v) === type;
}

const at = (path: string, key: string): string => (path ? `${path}.${key}` : key);

/** The part of JSON Schema that level.schema.json uses. A keyword it does not know throws: nothing goes unchecked. */
export function checkSchema(value: unknown, schema: Schema, root: Schema, path = ''): Diagnostic[] {
  const out: Diagnostic[] = [];
  const fail = (message: string, where = path): void => void out.push({ severity: 'error', path: where || '(file)', message });
  const sub = (v: unknown, s: unknown, where = path): Diagnostic[] => checkSchema(v, s as Schema, root, where);

  if (typeof schema.type === 'string' && !hasType(value, schema.type)) {
    fail(value === undefined ? 'is missing' : `must be ${schema.type}, is ${typeOf(value)}`);
    return out; // the other keywords would only repeat it
  }
  for (const [keyword, rule] of Object.entries(schema)) {
    switch (keyword) {
      case 'type':
      case 'then':
        break;
      case '$ref': {
        const name = String(rule).replace('#/$defs/', '');
        const target = (root.$defs as Record<string, Schema> | undefined)?.[name];
        if (!target) throw new Error(`Schema: unknown $ref ${String(rule)}`);
        out.push(...sub(value, target));
        break;
      }
      case 'const':
        if (value !== rule) fail(`must be ${JSON.stringify(rule)}`);
        break;
      case 'enum':
        if (!(rule as unknown[]).includes(value)) fail(`is ${JSON.stringify(value)}; allowed: ${(rule as unknown[]).join(', ')}`);
        break;
      case 'required':
        if (isObject(value)) for (const key of rule as string[]) if (!(key in value)) fail('is missing', at(path, key));
        break;
      case 'properties':
        if (isObject(value)) {
          for (const [key, s] of Object.entries(rule as Record<string, Schema>)) {
            if (key in value) out.push(...sub(value[key], s, at(path, key)));
          }
        }
        break;
      case 'additionalProperties':
        if (isObject(value)) {
          const known = Object.keys((schema.properties as object | undefined) ?? {});
          for (const key of Object.keys(value)) if (!known.includes(key)) out.push(...sub(value[key], rule, at(path, key)));
        }
        break;
      case 'items':
        if (Array.isArray(value)) value.forEach((v, i) => out.push(...sub(v, rule, `${path}[${i}]`)));
        break;
      case 'minItems':
        if (Array.isArray(value) && value.length < (rule as number)) fail(`needs at least ${rule} item(s), has ${value.length}`);
        break;
      case 'maxItems':
        if (Array.isArray(value) && value.length > (rule as number)) fail(`takes at most ${rule} item(s), has ${value.length}`);
        break;
      case 'minLength':
        if (typeof value === 'string' && value.length < (rule as number)) fail('must not be empty');
        break;
      case 'pattern':
        if (typeof value === 'string' && !new RegExp(rule as string).test(value)) fail(`"${value}" does not match ${rule}`);
        break;
      case 'minimum':
        if (typeof value === 'number' && value < (rule as number)) fail(`is ${value}, must be ${rule} or more`);
        break;
      case 'maximum':
        if (typeof value === 'number' && value > (rule as number)) fail(`is ${value}, must be ${rule} or less`);
        break;
      case 'exclusiveMinimum':
        if (typeof value === 'number' && value <= (rule as number)) fail(`is ${value}, must be more than ${rule}`);
        break;
      case 'allOf':
        for (const s of rule as Schema[]) out.push(...sub(value, s));
        break;
      case 'anyOf': {
        const tries = (rule as Schema[]).map((s) => sub(value, s));
        // The complaint of the first alternative: the useful one ("or null" comes second here).
        if (!tries.some((t) => t.length === 0)) out.push(...tries[0]);
        break;
      }
      case 'if':
        if (sub(value, rule).length === 0 && schema.then) out.push(...sub(value, schema.then));
        break;
      default:
        if (!NOTES.has(keyword)) throw new Error(`Schema: keyword "${keyword}" is not supported`);
    }
  }
  return out;
}

interface Entity {
  id: string;
  type: string;
  position: number[];
  params: Record<string, unknown>;
}
interface Checked {
  id: string;
  chunks: { id: string; collision: boolean; bounds: number[][] }[];
  spawns: { player: { position: number[] }; points?: Record<string, { position: number[] }> };
  waterVolumes: { id: string; bounds: number[][] }[];
  entities: Entity[];
}

function checkReferences(level: Checked, ctx: LevelContext): Diagnostic[] {
  const out: Diagnostic[] = [];
  const add = (severity: Severity, path: string, message: string): void => void out.push({ severity, path, message });

  if (ctx.folder && level.id !== ctx.folder) add('error', 'id', `is "${level.id}", but the file is in levels/${ctx.folder}/`);

  const unique = (list: { id: string }[], name: string): void => {
    const seen = new Map<string, number>();
    list.forEach((x, i) => {
      const first = seen.get(x.id);
      if (first !== undefined) add('error', `${name}[${i}].id`, `"${x.id}" is already used by ${name}[${first}]`);
      else seen.set(x.id, i);
    });
  };
  unique(level.chunks, 'chunks');
  unique(level.entities, 'entities');
  unique(level.waterVolumes, 'waterVolumes');

  const checkBounds = (b: number[][], path: string): void => {
    for (let a = 0; a < 3; a += 1) if (b[0][a] > b[1][a]) add('error', path, `minimum ${'xyz'[a]} is above its maximum`);
  };
  level.chunks.forEach((c, i) => checkBounds(c.bounds, `chunks[${i}].bounds`));
  level.waterVolumes.forEach((w, i) => checkBounds(w.bounds, `waterVolumes[${i}].bounds`));

  const solid = level.chunks.filter((c) => c.collision);
  if (solid.length === 0) add('error', 'chunks', 'no chunk has collision: true, there is nothing to stand on');
  const checkSpawn = (position: number[], path: string): void => {
    // Above a chunk is fine (she drops onto it); beside or below all of them she would fall out of the world.
    const over = solid.some(({ bounds: [lo, hi] }) =>
      position[0] >= lo[0] && position[0] <= hi[0] && position[2] >= lo[2] && position[2] <= hi[2] && position[1] >= lo[1] - 0.5);
    if (solid.length > 0 && !over) add('error', path, `[${position.join(', ')}] is outside every solid chunk's bounds`);
  };
  checkSpawn(level.spawns.player.position, 'spawns.player.position');
  for (const [name, p] of Object.entries(level.spawns.points ?? {})) {
    if (name === 'player') add('error', 'spawns.points.player', '"player" always means spawns.player: use another name');
    checkSpawn(p.position, `spawns.points.${name}.position`);
  }

  const byId = new Map(level.entities.map((e) => [e.id, e]));
  const keys = new Set<string>();
  const collectKeys = (type: unknown, params: unknown): void => {
    if (type === 'pickup_key' && isObject(params) && typeof params.keyId === 'string') keys.add(params.keyId);
  };
  for (const e of level.entities) {
    collectKeys(e.type, e.params);
    if (Array.isArray(e.params.drops)) for (const d of e.params.drops) if (isObject(d)) collectKeys(d.type, d.params);
  }
  level.entities.forEach((e, i) => {
    const p = e.params;
    const where = `entities[${i}].params`;
    const label = `(${e.id})`;
    if (typeof p.requiresKey === 'string' && !keys.has(p.requiresKey)) {
      add('warning', `${where}.requiresKey`, `no key "${p.requiresKey}" in this stage: it has to come from an earlier one ${label}`);
    }
    if (e.type === 'lever' && typeof p.targetId === 'string' && !byId.has(p.targetId)) {
      add('warning', `${where}.targetId`, `no entity "${p.targetId}" ${label}`);
    }
    if (e.type === 'trigger') {
      if (p.box === undefined && p.radius === undefined) add('warning', where, `neither box nor radius: a 2.5 m circle is used ${label}`);
      for (const t of (p.targets as string[] | undefined) ?? []) {
        if (!byId.has(t)) add('warning', `${where}.targets`, `no entity "${t}" ${label}`);
      }
    }
    if (e.type === 'zone_portal') {
      const target = p.targetLevel as string;
      if (ctx.levelIds && !ctx.levelIds.includes(target)) {
        add('error', `${where}.targetLevel`, `stage "${target}" is not in the manifest (${ctx.levelIds.join(', ')}) ${label}`);
      }
      const by = (p.triggeredBy as string[] | undefined) ?? [];
      for (const t of by) {
        const trigger = byId.get(t);
        if (!trigger) add('error', `${where}.triggeredBy`, `no entity "${t}" ${label}`);
        else if (trigger.type !== 'trigger') add('error', `${where}.triggeredBy`, `"${t}" is a ${trigger.type}, not a trigger ${label}`);
      }
      if (by.length === 0 && p.afterIntro !== true && p.onMessageOnly !== true) {
        add('warning', `${where}.triggeredBy`, `empty: nothing takes this exit, it only marks an arrival ${label}`);
      }
    }
  });
  return out;
}

export function validateLevel(data: unknown, schema: Schema, ctx: LevelContext = {}): Diagnostic[] {
  const shape = checkSchema(data, schema, schema);
  // References are only read once every field they use is known to be there.
  return shape.length > 0 ? shape : checkReferences(data as Checked, ctx);
}

/** What an exit asks of the stage it leads to: its arrival point must exist there. */
export function validateArrival(
  portal: { id: string; params: Record<string, unknown> },
  from: string,
  target: { id: string; spawns: { points?: Record<string, unknown> }; entities: readonly { type: string; params: Record<string, unknown> }[] },
): Diagnostic[] {
  const out: Diagnostic[] = [];
  const spawn = portal.params.targetSpawn;
  if (typeof spawn === 'string' && spawn !== 'player' && !target.spawns.points?.[spawn]) {
    out.push({ severity: 'error', path: `${portal.id}.targetSpawn`, message: `stage "${target.id}" has no spawns.points.${spawn}` });
  }
  if (portal.params.keepPosition === true) {
    const back = target.entities.some((e) => e.type === 'zone_portal' && e.params.targetLevel === from && e.params.keepPosition === true);
    if (!back) {
      out.push({
        severity: 'warning', path: `${portal.id}.keepPosition`,
        message: `stage "${target.id}" has no zone_portal back to "${from}" with keepPosition: she arrives at the spawn instead`,
      });
    }
  }
  return out;
}

export const hasErrors = (list: readonly Diagnostic[]): boolean => list.some((d) => d.severity === 'error');
export const formatDiagnostic = (file: string, d: Diagnostic): string => `${file}: ${d.severity}: ${d.path}: ${d.message}`;
