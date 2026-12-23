/**
 * The automatic playthrough (`?bundle=<name>&check=<stage>,<stage>`, dev server only; `npm run test:handoff`): plays
 * the first stage with real key and mouse input, takes its exit into the second and compares the two sides of the
 * handoff. With a check.json in the bundle it plays the steps written there; without one it tests the ground at the
 * spawn, a run and a jump, and walks into the exit. Reads the engine's private fields: a test, not an API.
 */
import * as THREE from 'three';
import { findFootContacts } from '../render/AnimationSystem';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- private engine fields
interface Step {
  name?: string;
  /** Run to [x, z]. `y`: height of the feet there. `landed`: a landing on the way. `airborneMax`: longest time off the ground. */
  to?: [number, number];
  y?: number;
  landed?: boolean;
  airborneMax?: number;
  /** A footstep of this surface must have been heard on the way. */
  surface?: string;
  /** Run at [x, z]: something solid must stop her. */
  blocked?: [number, number];
  /** Go to this entity and press E. */
  use?: string;
  jump?: boolean;
  hp?: number;
}
export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

const STEP_LIMIT_S = 25;
const angle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by;
const f = (n: number): string => n.toFixed(2);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

class Player {
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  time = 0;
  airborne = 0;
  longestAir = 0;
  landings = 0;
  readonly heard = new Set<string>();
  steps = 0;
  goal: THREE.Vector2 | null = null;
  private waiting: { until: () => boolean; limit: number; done: (ok: boolean) => void } | null = null;
  private forward = false;

  constructor(readonly e: Any) {
    const step = e.fixedUpdate.bind(e);
    e.fixedUpdate = (dt: number) => {
      step(dt);
      this.after(dt);
    };
    const play = e.audioManager.playFile.bind(e.audioManager);
    e.audioManager.playFile = (path: string, ...rest: unknown[]) => {
      for (const [surface, files] of Object.entries(e.onFootMode.footstepSounds as Record<string, string[]>)) {
        if (files.includes(path)) this.heard.add(surface);
      }
      if (Object.values(e.onFootMode.footstepSounds as Record<string, string[]>).some((files) => files.includes(path))) this.steps += 1;
      play(path, ...rest);
    };
  }

  get yaw(): number {
    return this.e.onFootMode.getFacingYaw();
  }

  read(): void {
    this.e.onFootMode.getFeetPosition(this.pos);
    this.e.onFootMode.getVelocity(this.vel);
  }

  key(code: string, down: boolean): void {
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  }

  private after(dt: number): void {
    this.time += dt;
    this.read();
    if (this.e.onFootMode.isGrounded()) {
      if (this.airborne > 0.1) this.landings += 1;
      this.airborne = 0;
    } else {
      this.airborne += dt;
      this.longestAir = Math.max(this.longestAir, this.airborne);
    }
    if (this.goal) {
      const off = angle(Math.atan2(-(this.goal.x - this.pos.x), -(this.goal.y - this.pos.z)) - this.e.onFootMode.cameraYaw);
      this.e.input.addTouchLook(-off * 150, 0); // the mouse turns her; closes on the target over a few steps
      this.hold(Math.abs(off) < 0.5);
    }
    const w = this.waiting;
    if (w && (w.until() || this.time > w.limit)) {
      this.waiting = null;
      w.done(w.until());
    }
  }

  private hold(on: boolean): void {
    if (on !== this.forward || (on && !this.e.input.isKeyDown('KeyW'))) this.key('KeyW', on);
    this.forward = on;
  }

  wait(until: () => boolean, seconds = STEP_LIMIT_S): Promise<boolean> {
    return new Promise((done) => {
      this.waiting = { until, limit: this.time + seconds, done };
    });
  }

  async runTo(x: number, z: number, within = 0.4, seconds = STEP_LIMIT_S): Promise<boolean> {
    this.goal = new THREE.Vector2(x, z);
    return this.wait(() => Math.hypot(this.pos.x - x, this.pos.z - z) < within, seconds);
  }

  stop(): void {
    this.goal = null;
    this.hold(false);
  }

  async jump(): Promise<string> {
    this.stop();
    await this.wait(() => this.e.onFootMode.isGrounded(), 3);
    const [y, landings] = [this.pos.y, this.landings];
    let top = y;
    this.key('Space', true);
    await this.wait(() => ((top = Math.max(top, this.pos.y)), this.landings > landings), 4);
    this.key('Space', false);
    return top - y > 0.3 && this.landings > landings && near(this.pos.y, y, 0.05) ? '' : `rose ${f(top - y)} m, landings ${this.landings - landings}`;
  }
}

/** Everything that belongs to the stage being played, to see that none of it is left in the next one. */
function belongings(e: Any): Set<unknown> {
  return new Set<unknown>([
    ...e.collisionWorld.chunkList, ...e.worldManager.spawnedEntities.map((s: Any) => s.root), ...e.worldManager.loadedRoots,
    ...e.interactableSystem.triggers, ...e.enemyManager.enemies,
  ]);
}

export async function runLevelCheck(
  engine: unknown, stages: readonly string[], part: string | null, onResult: (r: CheckResult) => void,
): Promise<CheckResult[]> {
  const e = engine as Any;
  const results: CheckResult[] = [];
  const add = (name: string, ok: boolean, detail = ''): void => {
    const r = { name, ok, detail };
    results.push(r);
    onResult(r);
  };
  const errors: string[] = [];
  const consoleError = console.error;
  let expectErrors = false;
  console.error = (...args: unknown[]) => {
    if (!expectErrors) errors.push(args.map(String).join(' '));
    consoleError(...args);
  };
  window.addEventListener('error', (ev) => errors.push(ev.message));
  window.addEventListener('unhandledrejection', (ev) => errors.push(String(ev.reason)));

  const me = new Player(e);
  const entities = (): Any[] => e.worldManager.getSpawnedEntities();
  const find = (id: string): Any => entities().find((s) => s.def.id === id);
  const inventory = (): string => JSON.stringify(e.inventory.getState());
  const routes = ((await e.assetProvider.loadJson('check.json')) ?? {}) as Record<string, Step[]>;

  const onFoot = (): boolean => e.controlModes.getActiveModeId() === 'on_foot';
  const play = async (stage: string): Promise<void> => {
    if (!onFoot()) {
      add(`${stage}: starts in ${e.controlModes.getActiveModeId()} mode`, true, 'checks on foot do not apply');
      return;
    }
    const steps = routes[stage] ?? [];
    if (steps.length === 0) {
      add(`${stage}: ground under the spawn`, await me.wait(() => e.onFootMode.isGrounded(), 3), `feet at y ${f(me.pos.y)}`);
      const from = me.pos.clone();
      me.key('KeyW', true);
      await me.wait(() => false, 1);
      me.key('KeyW', false);
      add(`${stage}: runs`, me.pos.distanceTo(from) > 0.5, `${f(me.pos.distanceTo(from))} m in 1 s`);
      const jumped = await me.jump();
      add(`${stage}: jump and landing`, jumped === '', jumped);
      return;
    }
    for (const s of steps) {
      const landings = me.landings;
      me.longestAir = 0;
      me.heard.clear();
      let problem = '';
      if (s.hp !== undefined) e.combatSystem.setHp(s.hp);
      if (s.to) {
        if (!(await me.runTo(...s.to))) problem = `stuck at ${me.pos.toArray().map(f).join(', ')}`;
        else if (s.y !== undefined && !near(me.pos.y, s.y, 0.08)) problem = `feet at y ${f(me.pos.y)}, not ${s.y}`;
        else if (s.landed && me.landings === landings) problem = 'no landing';
        else if (s.airborneMax !== undefined && me.longestAir > s.airborneMax) problem = `${f(me.longestAir)} s off the ground`;
      } else if (s.blocked) {
        if (await me.runTo(...s.blocked, 0.5, 3)) problem = 'went through';
        else if (Math.hypot(me.pos.x - s.blocked[0], me.pos.z - s.blocked[1]) > 3) problem = 'never reached it';
        me.stop();
      } else if (s.use) {
        const target = find(s.use);
        if (!target) problem = 'no such entity';
        else {
          let done = false;
          const off = [
            e.eventBus.on('pickup:collected', (ev: Any) => (done ||= ev.entityId === s.use)),
            e.eventBus.on('door:opened', (ev: Any) => (done ||= ev.doorId === s.use)),
            e.eventBus.on('lever:toggled', (ev: Any) => (done ||= ev.leverId === s.use)),
          ];
          const [x, , z] = target.def.position;
          await me.runTo(x, z, 1.4);
          me.key('KeyE', true);
          await me.wait(() => done, 1);
          me.key('KeyE', false);
          off.forEach((o: () => void) => o());
          if (!done) problem = `E did nothing; prompt "${e.interactableSystem.getPromptState().text}"`;
          me.stop();
          await me.wait(() => false, 0.9); // a door needs a moment to open
        }
      } else if (s.jump) {
        problem = await me.jump();
      }
      if (!problem && s.surface && !me.heard.has(s.surface)) problem = `no footstep on ${s.surface}; heard ${[...me.heard].join(', ') || 'none'}`;
      if (s.name) add(`${stage}: ${s.name}`, problem === '', problem);
    }
  };

  /** Takes the exit of the running stage that leads to `target`, on foot. */
  const handoff = async (from: string, target: string): Promise<boolean> => {
    const label = `${from} -> ${target}`;
    const portal = entities().map((s) => s.def).find((d) => d.type === 'zone_portal' && d.params.targetLevel === target && d.params.triggeredBy?.length);
    const trigger = portal && find(portal.params.triggeredBy[0])?.def;
    if (!trigger) {
      add(`${label}: exit`, false, `no zone_portal to "${target}" with a trigger`);
      return false;
    }
    const at = trigger.params.box?.center ?? trigger.position;
    const reach = trigger.params.box ? Math.hypot(trigger.params.box.half[0], trigger.params.box.half[2]) : trigger.params.radius ?? 2.5;
    if (!routes[from]) {
      // No route: start next to the exit, on the first side with level ground and a free way in.
      const hit = { hit: false, distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
      const way = { ...hit, point: new THREE.Vector3(), normal: new THREE.Vector3() };
      const [down, dir, o] = [new THREE.Vector3(0, -1, 0), new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        o.set(at[0] + Math.sin(a) * (reach + 2), at[1] + 1.5, at[2] + Math.cos(a) * (reach + 2));
        e.collisionWorld.raycast(o, down, 5, hit);
        if (!hit.hit || hit.normal.y < 0.8) continue;
        dir.set(-Math.sin(a), 0, -Math.cos(a));
        e.collisionWorld.raycast(o.clone().setY(hit.point.y + 0.8), dir, reach + 2, way);
        if (way.hit) continue;
        e.onFootMode.placeAtSpawn({ position: [o.x, hit.point.y + 0.05, o.z], rotationY: a });
        break;
      }
    }
    const old = belongings(e);
    const leaving = { hp: 0, inventory: '', yaw: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), taken: false };
    const arriving = { hp: 0, inventory: '', yaw: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), left: 0, ready: false };
    const off = [
      e.eventBus.on('trigger:entered', (ev: Any) => {
        if (!portal.params.triggeredBy.includes(ev.triggerId) || leaving.taken) return;
        me.read();
        Object.assign(leaving, { taken: true, hp: e.combatSystem.getHp(), inventory: inventory(), yaw: me.yaw });
        leaving.pos.copy(me.pos);
        leaving.vel.copy(me.vel);
      }),
      e.eventBus.on('engine:ready', () => {
        me.goal = null; // W stays down: she should run on
        me.read();
        Object.assign(arriving, { ready: true, hp: e.combatSystem.getHp(), inventory: inventory(), yaw: me.yaw });
        arriving.pos.copy(me.pos);
        arriving.vel.copy(me.vel);
        arriving.left = [...belongings(e)].filter((x) => old.has(x)).length;
      }),
    ];
    me.goal = new THREE.Vector2(at[0], at[2]);
    for (let i = 0; i < 1200 && !arriving.ready; i += 1) await sleep(50);
    off.forEach((o: () => void) => o());
    add(`${label}: exit taken, next stage running`, arriving.ready && e.activeLevelId === target, leaving.taken ? `in ${e.activeLevelId}` : 'the trigger never fired');
    if (!arriving.ready) return false;

    add(`${label}: health kept`, arriving.hp === leaving.hp, `${leaving.hp} -> ${arriving.hp}`);
    add(`${label}: inventory kept`, arriving.inventory === leaving.inventory, arriving.inventory === leaving.inventory ? '' : `${leaving.inventory} -> ${arriving.inventory}`);
    const next = e.runningLevel;
    const back = portal.params.keepPosition === true
      ? next.entities.find((d: Any) => d.type === 'zone_portal' && d.params.targetLevel === from && d.params.keepPosition === true) : undefined;
    const turn = back ? angle(back.rotation[1] - portal.rotation[1]) : 0;
    const spawn = next.spawns.points?.[portal.params.targetSpawn] ?? next.spawns.player;
    const wantYaw = back ? leaving.yaw + turn : spawn.rotationY;
    const want = back
      ? leaving.pos.clone().sub(new THREE.Vector3(...portal.position)).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(new THREE.Vector3(...back.position))
      : new THREE.Vector3(...spawn.position);
    const allowed = back ? 0.3 : 0.06; // up to a few steps pass between the trigger and the moment the exit is taken
    add(`${label}: arrives at ${back ? 'the same place by the exit' : `spawn "${portal.params.targetSpawn ?? 'player'}"`}`, arriving.pos.distanceTo(want) <= allowed, `${f(arriving.pos.distanceTo(want))} m off`);
    add(`${label}: facing`, Math.abs(angle(arriving.yaw - wantYaw)) < 0.05, `${f(arriving.yaw)} rad, expected ${f(angle(wantYaw))}`);
    if (back || portal.params.keepVelocity === true) {
      const wantVel = leaving.vel.clone().setY(0).applyAxisAngle(new THREE.Vector3(0, 1, 0), wantYaw - leaving.yaw);
      add(`${label}: speed and direction kept`, wantVel.distanceTo(arriving.vel.clone().setY(0)) < 0.3, `${f(leaving.vel.length())} -> ${f(arriving.vel.length())} m/s`);
      const slowest = { v: Infinity };
      const start = me.time;
      await me.wait(() => ((slowest.v = Math.min(slowest.v, Math.hypot(me.vel.x, me.vel.z))), me.time - start > 0.4), 1);
      add(`${label}: runs on without a stop`, slowest.v > leaving.vel.length() * 0.8, `slowest ${f(slowest.v)} m/s`);
    }
    me.stop();
    add(`${label}: nothing of the old stage left`, arriving.left === 0, `${arriving.left} object(s)`);
    const ids = new Set<string>(next.entities.map((d: Any) => d.id));
    const stray = entities().filter((s) => !ids.has(s.def.id)).length + e.interactableSystem.triggers.filter((t: Any) => !ids.has(t.id)).length;
    add(`${label}: only its own entities and triggers`, stray === 0, `${stray} stray`);
    const auto = e.saves.read('auto');
    add(`${label}: autosave of the new stage`, auto?.levelId === target && auto.player.hp === arriving.hp && JSON.stringify(auto.inventory) === arriving.inventory,
      auto ? `${auto.levelId}, hp ${auto.player.hp}` : 'none');
    return true;
  };

  const [first, second] = stages;
  e.skipAllScenes = true; // stages with an opening scene start in play
  await me.wait(() => e.controlModes.isEnabled(), 10);
  add(`${first}: loads`, e.activeLevelId === first, `running ${e.activeLevelId}`);
  if (part === 'visit') {
    // The second stage only plays a scene and leads back by itself: the first must be as she left it.
    const portal = entities().map((s) => s.def).find((d) => d.type === 'zone_portal' && d.params.targetLevel === second);
    const trigger = portal?.params.triggeredBy?.[0];
    await me.wait(() => e.onFootMode.isGrounded(), 3);
    e.combatSystem.setHp(63);
    const enemies = e.enemyManager.enemies.length;
    const before = inventory();
    const been: string[] = [];
    const off = e.eventBus.on('engine:ready', () => been.push(e.activeLevelId));
    if (trigger) e.eventBus.emit('trigger:entered', { triggerId: trigger, event: 'exit' });
    for (let i = 0; i < 900 && been.length < 2; i += 1) await sleep(50);
    off();
    add(`${first} -> ${second} -> ${first}: goes and comes back by itself`, been.join() === `${second},${first}`, been.join(' then ') || 'no exit taken');
    add(`${first}: health and inventory as before`, e.combatSystem.getHp() === 63 && inventory() === before, `hp ${e.combatSystem.getHp()}`);
    add(`${first}: same enemies as before`, e.enemyManager.enemies.length === enemies, `${enemies} -> ${e.enemyManager.enemies.length}`);
    add(`${first}: stands on the ground`, await me.wait(() => e.onFootMode.isGrounded(), 5), `feet at ${me.pos.toArray().map(f).join(', ')}`);
  }
  const through = part === null || part === 'handoff';
  if (through) await play(first);
  if (through && (await handoff(first, second))) {
    const carried = { hp: e.combatSystem.getHp(), inventory: inventory() };
    await play(second);

    // Restart and save games keep what she brought.
    const same = (): boolean => e.combatSystem.getHp() === carried.hp && inventory() === carried.inventory;
    await e.restartLevel();
    add(`${second}: restart keeps what she came with`, same() && e.activeLevelId === second, `hp ${e.combatSystem.getHp()}`);
    await me.wait(() => e.onFootMode.isGrounded(), 3);
    const saved = e.saveGame('quick');
    e.inventory.reset();
    e.combatSystem.setHp(5);
    const loaded = await e.loadGame('quick');
    add(`${second}: save and load`, saved && loaded && same(), `hp ${e.combatSystem.getHp()}`);
    e.inventory.reset();
    await e.restartLevel();
    add(`${second}: restart after a load`, same(), `hp ${e.combatSystem.getHp()}`);

    // Broken next stages: a message, and this one goes on.
    const realFetch = window.fetch;
    const goodText = await (await realFetch(await e.assetProvider.resolveUrl(`levels/${first}/level.json`))).text();
    const lacking = JSON.parse(goodText);
    delete lacking.spawns;
    const noMesh = JSON.parse(goodText);
    noMesh.chunks[0].mesh = 'levels/none/none.glb';
    const cases: [string, string, string | null, string][] = [
      ['missing file', 'no_such_stage', null, 'missing'], ['malformed JSON', first, goodText.slice(0, 200), 'not valid JSON'],
      ['missing field', first, JSON.stringify(lacking), 'spawns'], ['missing geometry', first, JSON.stringify(noMesh), 'mesh'],
    ];
    expectErrors = true;
    for (const [name, id, text, says] of cases) {
      const logged: string[] = [];
      const log = console.error;
      console.error = (...args: unknown[]) => void logged.push(args.map(String).join(' '));
      if (text !== null) {
        window.fetch = (input, init) => String(input).includes(`levels/${first}/level.json`) && init?.method !== 'HEAD'
          ? Promise.resolve(new Response(text, { headers: { 'content-type': 'application/json' } })) : realFetch(input, init);
      }
      const mode = e.controlModes.getActiveModeId();
      const went = await e.switchLevel(id, true);
      window.fetch = realFetch;
      console.error = log;
      const from = me.pos.clone();
      if (onFoot()) {
        me.key('KeyW', true);
        await me.wait(() => me.pos.distanceTo(from) > 0.3, 1);
        me.key('KeyW', false);
      }
      const goesOn = onFoot() ? me.pos.distanceTo(from) > 0.3 : e.controlModes.isEnabled() && e.controlModes.getActiveModeId() === mode;
      const ok = went === false && e.activeLevelId === second && logged.some((l) => l.includes(says)) && goesOn;
      add(`refuses a stage with ${name} and plays on`, ok, logged[0] ?? 'nothing logged');
    }
    expectErrors = false;

    const wayBack = e.runningLevel.entities.some((d: Any) => d.type === 'zone_portal' && d.params.targetLevel === first && d.params.triggeredBy?.length);
    if (wayBack && onFoot()) await handoff(second, first);
  }

  if (part === null || part === 'rounds') {
    // To and fro: what one visit leaves behind would pile up.
    const count = async (): Promise<Record<string, number>> => {
      await e.switchLevel(first, true);
      await e.switchLevel(second, true);
      for (let i = 0; i < 6; i += 1) await sleep(50);
      e.rendererManager.renderer.render(e.rendererManager.scene, e.rendererManager.camera);
      const { geometries, textures } = e.rendererManager.renderer.info.memory;
      let objects = 0;
      e.rendererManager.scene.traverse(() => (objects += 1));
      return { geometries, textures, objects, solids: e.collisionWorld.chunkList.length, actors: e.animationSystem.actors.size };
    };
    const one = await count();
    await count();
    const three = await count();
    const grown = Object.keys(one).filter((k) => three[k] > one[k]);
    add('three rounds of both stages leave nothing behind', grown.length === 0, JSON.stringify(three) + (grown.length ? ` grew: ${grown.join(', ')} from ${JSON.stringify(one)}` : ''));
  }
  const actor = e.animationSystem.actors.get('player');
  if (actor?.mixer && onFoot() && through) {
    // A body with recorded clips: its footsteps come from the clips' own foot contacts, two feet to a run cycle.
    const run = actor.clipActions.run?.getClip();
    const times = run ? findFootContacts(actor.root, run) : null;
    const steps = me.steps;
    me.key('KeyW', true);
    await me.wait(() => false, 1.5);
    me.key('KeyW', false);
    const [heard, expected] = [me.steps - steps, run ? (1.5 / run.duration) * 2 : 0];
    add('footsteps timed by the run clip', times?.length === 2 && Math.abs(heard - expected) <= 1.5,
      times ? `down at ${times.map(f).join(' and ')} s of ${f(run.duration)} s; heard ${heard} in 1.5 s, expected about ${f(expected)}` : 'no foot contacts found');
  }
  add('no errors in the console', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.error = consoleError;
  return results;
}

/** Starts the run, shows its results on the page and reports them to scripts/play_check.ts. */
export async function startLevelCheck(engine: unknown, stages: readonly string[]): Promise<void> {
  const list = document.createElement('pre');
  list.style.cssText = 'position:fixed;right:8px;top:8px;z-index:9999;max-height:95vh;overflow:auto;margin:0;padding:8px;background:#000c;color:#fff;font:12px monospace';
  document.body.appendChild(list);
  const show = (r: CheckResult): void => void (list.textContent += `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail.slice(0, 140)})` : ''}\n`);
  const send = (body: object): Promise<unknown> => fetch('/__level_check', { method: 'POST', body: JSON.stringify(body) }).catch(() => undefined);
  try {
    const part = new URLSearchParams(window.location.search).get('part');
    const results = await runLevelCheck(engine, stages, part, (r) => {
      show(r);
      void send({ result: r });
    });
    list.textContent += `${results.filter((r) => r.ok).length}/${results.length} passed\n`;
    await send({ done: true });
  } catch (err) {
    const r = { name: 'the run itself', ok: false, detail: err instanceof Error ? `${err.message} ${err.stack ?? ''}` : String(err) };
    show(r);
    await send({ result: r });
    await send({ done: true });
  }
}
