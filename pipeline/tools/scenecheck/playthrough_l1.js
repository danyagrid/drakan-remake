// Level 1 playthrough: plays Ruined Village from New Game towards Wartok Canyons through the real game systems
// (interact key, mouse attacks, pickups, triggers, level logic, saves, scenes, Arokh's flight controls).
// Movement shortcut, said in every report: between targets Rynn is placed next to the next target (placeAtSpawn)
// instead of walking the route; everything that happens at a target runs through the normal input and systems.
// No god mode, no cheats that change logic. Scenes play in full unless fastScenes is set (they have their own checks).
//
// Usage (dev server with &cheats&bgtick, fresh page load of ruined_village):
//   eval(await (await fetch('/export/zz_playthrough_l1.js')).text());
//   __playthroughL1({ fastScenes: true });   // poll window.__pt (steps so far) and window.__ptDone
//   __playthroughL1({ fastScenes: true, from: 'E' });   // only stage E, on a game already that far
// Result: window.__pt = [{ stage, step, ok, info }], window.__ptDone = true when finished.
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (cond, ms, every = 150) => {
    const end = performance.now() + ms;
    while (performance.now() < end) { if (cond()) return true; await sleep(every); }
    return !!cond();
  };

  window.__playthroughL1 = async (opts = {}) => {
    const e = window.__engine, c = e.cutscenePlayer, I = e.input, of = e.onFootMode, inv = e.inventory;
    const IS = e.interactableSystem, L = e.levelLogic, CS = e.combatSystem;
    const out = []; window.__pt = out; window.__ptDone = false;
    let stage = '-';
    const log = (step, ok, info = '') => { out.push({ stage, step, ok: !!ok, info: String(info) }); };
    const ents = () => e.worldManager.getSpawnedEntities();
    const ent = (id) => ents().find((x) => x.def.id === id) || null;
    const feet = () => of.feetPos.clone();
    const tap = async (code) => { I.pressVirtualKey(code); await sleep(150); I.releaseVirtualKey(code); await sleep(80); };
    const click = async (b = 0) => { I.pressVirtualMouse(b); await sleep(80); I.releaseVirtualMouse(b); await sleep(60); };
    const yawTo = (from, to) => Math.atan2(-(to[0] - from[0]), -(to[2] - from[2]));
    // Movement shortcut: stand `dist` m from a point on the side Rynn comes from, facing it.
    // opts.walk (no-cheat real-player run): Rynn WALKS there with real keys along a route found by __reachWalk
    // (load zz_reachwalk.js first). A leg she cannot walk is logged in window.__ptWalk with ok false, and only then
    // is she placed, so the run goes on and the report names every leg that is not walkable.
    const walkLegs = window.__ptWalk = window.__ptWalk || [];
    const walkTo = async (p, dist) => {
      const f0 = feet();
      if (Math.hypot(f0.x - p[0], f0.z - p[2]) <= dist + 0.6 && Math.abs(f0.y - p[1]) < 1.5) return true;
      if (Math.hypot(f0.x - p[0], f0.z - p[2]) < 10 && Math.abs(f0.y - p[1]) < 1.5) { // close (a fight): walk straight
        const w = await window.__walkTo(p, 5000);
        if (w.dist <= dist + 0.8) return true;
      }
      // The search runs on the game's own thread: keep it to the area around start and target (a wider second try
      // if that finds nothing), or the game stalls for minutes and Rynn stands still meanwhile.
      const search = async (pad, maxNodes) => {
        const lo = [Math.min(f0.x, p[0]) - pad, Math.min(f0.y, p[1]) - 25, Math.min(f0.z, p[2]) - pad];
        const hi = [Math.max(f0.x, p[0]) + pad, Math.max(f0.y, p[1]) + 25, Math.max(f0.z, p[2]) + pad];
        return window.__reachWalk({ start: f0.toArray(), targets: { t: p }, step: 1.0, maxNodes, thin: 3, jumps: true,
          maxFall: 6.5, box: [lo, hi] });
      };
      let r = await search(25, 12000);
      if (!(r.reached.t && r.reached.t.reached)) r = await search(70, 30000);
      const rt = r.reached.t;
      const leg = { stage, from: f0.toArray().map((x) => +x.toFixed(1)), to: p.map((x) => +x.toFixed(1)),
        found: !!(rt && rt.reached), searchDist: rt ? +rt.dist.toFixed(2) : null, walked: false, info: '' };
      walkLegs.push(leg);
      if (!rt || !rt.route) { leg.info = 'no route'; return false; }
      for (const wp of rt.route.concat([rt.nearest])) {
        let w = await window.__walkTo(wp, 12000);
        if (w.stuck && w.dist > 0.8) { // a player jumps over a rim or gap the route jumps: W held, tap Space
          I.pressVirtualKey('KeyW'); await tap('Space'); await sleep(500); I.releaseVirtualKey('KeyW');
          w = await window.__walkTo(wp, 8000);
        }
        if (w.stuck && w.dist > 1.2) {
          leg.info = `stuck at ${w.end} (${w.dist} m from waypoint ${wp.map((x) => +(+x).toFixed(1))})`;
          leg.route = rt.route; leg.jumps = rt.jumps; leg.swims = rt.swims;
          return false;
        }
        if (CS.isDead()) { leg.info = 'died on the way'; return false; }
      }
      const f1 = feet();
      leg.walked = Math.hypot(f1.x - p[0], f1.z - p[2]) <= dist + 1.5;
      if (!leg.walked) leg.info = `ended ${Math.hypot(f1.x - p[0], f1.z - p[2]).toFixed(1)} m away`;
      return leg.walked;
    };
    const goNear = async (p, dist = 1.4) => {
      if (opts.walk && await walkTo(p, dist)) {
        const f = feet(); await window.__mouseTurnTo(yawTo([f.x, f.y, f.z], p)); await sleep(300); return;
      }
      const f = feet();
      let dx = f.x - p[0], dz = f.z - p[2];
      const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const at = [p[0] + dx * dist, p[1] + 0.3, p[2] + dz * dist];
      of.placeAtSpawn({ position: at, rotationY: yawTo(at, p) });
      of.facingYaw = of.cameraYaw = yawTo(at, p);
      await sleep(400);
    };
    const sceneDone = async (ms = 240000) => {
      await sleep(400);
      if (opts.fastScenes) { while (c.isPlaying()) { c.skip(); await sleep(300); } }
      return waitFor(() => { if (opts.fastScenes && c.isPlaying()) c.skip(); return !c.isPlaying() && e.sceneDepth === 0; }, ms, 300);
    };
    const prompt = () => IS.getPromptState();
    // done(): the interaction's effect; the press is retried (closer, other sides) until it holds.
    const interact = async (id, done = null) => {
      const x = ent(id); if (!x) return { ok: false, info: 'no entity ' + id };
      // The prompt must point at this object (a door beside a pickup once took the key press): come closer, then
      // try other sides.
      let seen = false;
      for (const [dist, turn] of [[1.4, 0], [0.9, 0], [1.2, Math.PI / 2], [1.2, -Math.PI / 2], [1.2, Math.PI]]) {
        if (turn) {
          const f = feet(), q = x.def.position, a = Math.atan2(f.z - q[2], f.x - q[0]) + turn;
          const side = [q[0] + Math.cos(a) * 2, q[1] + 0.3, q[2] + Math.sin(a) * 2];
          if (opts.walk) await window.__walkTo(side, 4000); // a player walks round to the other side
          else of.placeAtSpawn({ position: side, rotationY: 0 });
          await sleep(200);
        }
        await goNear(x.def.position, dist);
        if (!(await waitFor(() => prompt().visible && prompt().targetId === id, 1200))) continue;
        seen = true;
        const text = prompt().text;
        I.pressVirtualKey('KeyE'); await sleep(120); I.releaseVirtualKey('KeyE');
        if (!done || await waitFor(done, 1500)) return { ok: true, info: 'prompt "' + text + '"' };
      }
      return { ok: false, info: seen ? 'pressed E on ' + id + ', no effect' : 'no prompt for ' + id + ' (prompt on ' + (prompt().targetId || 'nothing') + ')' };
    };
    const enemy = (id) => e.enemyManager.enemiesById.get(id);
    const hp = () => CS.getHp();
    const fight = async (id, ms = 45000) => {
      const en = enemy(id); if (!en) return { ok: false, info: 'no enemy ' + id };
      const start = performance.now(); let swings = 0, potions = 0;
      if (opts.sense) { // as a careful player: guard up near it, a blow in the gap after each of its attacks, a potion when she is low
        const real = I.isMouseDown; let guard = false, was = '', gap = 0, last = performance.now(); I.isMouseDown = (b) => (b === 2 ? guard : real.call(I, b));
        try {
          while (performance.now() - start < ms * 3 && en.hp > 0 && en.state !== 'dead' && !CS.isDead()) {
            const p = en.root.position, f = feet(), d = Math.hypot(f.x - p.x, f.z - p.z); of.facingYaw = of.cameraYaw = yawTo([f.x, 0, f.z], [p.x, 0, p.z]);
            const now = performance.now(); gap -= (now - last) / 1000; last = now; const st = en.state === 'attack' && en.attackDidStrike ? 'spent' : en.state; if (st === 'spent' && was !== 'spent') gap = 0.7; was = st; // its blow is out: it cannot duck now
           
            if (d > 2.6) { guard = false; await goNear([p.x, p.y, p.z], 1.6); continue; }
            if (hp() < CS.getMaxHp() * 0.45 && potions < 4) { await tap('KeyQ'); potions++; }
            const strike = en.state === 'idle' || en.state === 'stagger' || gap > 0 || !(en.defenseChance > 0) && (en.state !== 'attack' && en.attackCooldownTimer > 0.35);
            guard = !strike; if (strike && !CS.isSwinging()) { await click(0); swings++; } else await sleep(40);
          }
        } finally { delete I.isMouseDown; }
      }
      while (performance.now() - start < ms && en.hp > 0 && en.state !== 'dead' && !CS.isDead()) {
        const p = en.root.position;
        const f = feet();
        if (Math.hypot(f.x - p.x, f.z - p.z) > 2.2) await goNear([p.x, p.y, p.z], 1.6);
        if (opts.walk) await window.__mouseTurnTo(yawTo([f.x, 0, f.z], [p.x, 0, p.z]), 600);
        else of.facingYaw = of.cameraYaw = yawTo([f.x, 0, f.z], [p.x, 0, p.z]);
        await click(0); swings++;
        if (hp() < 35 && potions < 4) { await tap('KeyQ'); potions++; }
        await sleep(220);
      }
      const dead = en.hp <= 0 || en.state === 'dead';
      return { ok: dead && !CS.isDead(), info: `${id}: ${dead ? 'defeated' : 'alive hp ' + en.hp} after ${swings} swings, ${potions} potions, player hp ${hp()}` };
    };
    const nearestOf = (type, n = 1) => {
      const f = feet();
      return ents().filter((x) => x.def.type === type && (type.startsWith("enemy") || x.root.visible) && (!type.startsWith('enemy') || (enemy(x.def.id) && enemy(x.def.id).hp > 0)))
        .sort((a, b) => Math.hypot(a.def.position[0] - f.x, a.def.position[2] - f.z) - Math.hypot(b.def.position[0] - f.x, b.def.position[2] - f.z))
        .slice(0, n);
    };
    // A player fights an enemy he can reach: in walk mode, the nearest one on Rynn's own level (within 3 m of height;
    // the cellar Wartoks under the tavern floor were picked through the floor once, 117 swings at nothing).
    const fightTarget = (type) => {
      const f = feet();
      const list = nearestOf(type, 12);
      const pick = opts.walk ? list.find((x) => Math.abs(x.def.position[1] - f.y) < 3) : list[0];
      return (pick || list[0])?.def.id;
    };
    const step = async (name, fn) => {
      if (opts.from && stage < opts.from) return true; // rerun from a later stage on a game already that far
      try { const r = await fn(); log(name, r.ok, r.info); return r.ok; } catch (err) { log(name, false, 'ERR ' + err.message); return false; }
    };

    // The game must run at a real frame rate, or fights and timed scenes say nothing (a hidden pane once ran at
    // 1.5 fps: 83 swings for one Wartok). Measured first; below 20 fps the run stops and says so.
    // Game steps per second (the loop's steps, so `&bgtick` counts when the page's frames are throttled).
    const loop = e.loop, origStep = loop.step; let steps = 0;
    loop.step = function (t) { steps++; return origStep.call(this, t); };
    await sleep(1500); loop.step = origStep;
    const fps = steps / 1.5;
    if (fps < 20) { log('frame rate', false, `${fps.toFixed(1)} game steps/s: show the page or add &bgtick, and rerun`); window.__ptDone = true; return out; }
    log('frame rate', true, `${fps.toFixed(0)} game steps/s`);

    stage = 'A';
    // ---- Stage A: New Game -> 1.1 -> 1.2a -> 1.3 -> control, 0 keys, unarmed, 100 HP
    await step('opening scenes 1.1 -> 1.2a -> 1.3 end', async () => {
      const played = [];
      e.startNewGame('ruined_village'); // the menu's New Game: a direct ?level= load skips the opening scenes
      await sleep(1500);
      const t0 = performance.now();
      while (performance.now() - t0 < 300000) {
        if (c.isPlaying() && c.activeTrack && !played.includes(c.activeTrack.id)) played.push(c.activeTrack.id);
        if (opts.fastScenes && c.isPlaying()) c.skip();
        if (!c.isPlaying() && played.length && performance.now() - t0 > 3000) { await sleep(1500); if (!c.isPlaying() && e.sceneDepth === 0) break; } // sceneDepth: between scenes the next one still loads
        await sleep(250);
      }
      return { ok: played.length >= 3, info: 'played ' + played.join(' > ') + (opts.fastScenes ? ' (skipped through)' : '') };
    });
    await step('start state', async () => {
      const s = inv.getSnapshot ? inv.getSnapshot() : inv.getState();
      const keys = (s.keys || []).length, weapon = inv.getEquippedWeapon();
      const mode = e.controlModes.getActiveModeId();
      const ok = mode === 'on_foot' && keys === 0 && (!weapon || /unarmed/i.test(weapon.name || weapon.id || '')) && hp() === CS.getMaxHp();
      return { ok, info: `mode ${mode}, keys ${keys}, weapon ${weapon ? weapon.name || weapon.id : 'none'}, hp ${hp()}` };
    });

    // ---- Stage B: village
    stage = 'B';
    await step('pick up a weapon', async () => {
      const w = nearestOf('pickup_weapon')[0]; if (!w) return { ok: false, info: 'none' };
      const unarmed = () => { const q = inv.getEquippedWeapon(); return !q || /unarmed/i.test(q.name || q.id || ''); };
      const r = await interact(w.def.id, () => (IS.getState().collected || []).includes(w.def.id));
      await sleep(400);
      for (let i = 0; i < 4 && unarmed(); i++) await tap('KeyV'); // cycle to the new weapon, as a player would
      const eq = inv.getEquippedWeapon();
      return { ok: r.ok && !unarmed(), info: r.info + '; equipped ' + (eq ? eq.name || eq.id : 'none') };
    });
    await step('break a destructible', async () => {
      const b = nearestOf('prop_destructible').find((x) => !(IS.getState().broken || []).includes(x.def.id));
      if (!b) return { ok: false, info: 'none' };
      await goNear(b.def.position, 1.3);
      for (let i = 0; i < 8 && !(IS.getState().broken || []).includes(b.def.id); i++) { await click(0); await sleep(450); }
      const ok = (IS.getState().broken || []).includes(b.def.id);
      return { ok, info: b.def.id + (ok ? ' broken' : ' not broken') };
    });
    await step('melee: a Wartok', async () => fight(fightTarget('enemy_wartok')));
    await step('melee: a Scavenger', async () => fight(fightTarget('enemy_scavenger')));
    // A potion inside an unbroken barrel (the original keeps some there) is not taken until the barrel is broken.
    const rec = (id) => IS.pickups.find((x) => x.id === id);
    const enclosed = (x) => { const r = rec(x.def.id); return !!r && IS.insideIntactProp(r.root); };
    await step('pick up a potion', async () => {
      const p = nearestOf('pickup_potion', 40).find((x) => !enclosed(x)); if (!p) return { ok: false, info: 'none' };
      const r = await interact(p.def.id, () => (IS.getState().collected || []).includes(p.def.id)); await sleep(300);
      return { ok: r.ok && (IS.getState().collected || []).includes(p.def.id), info: r.info };
    });
    await step('potion in a barrel: break the barrel first', async () => {
      const p = nearestOf('pickup_potion', 40).find(enclosed); if (!p) return { ok: false, info: 'no potion inside a barrel' };
      const pr = rec(p.def.id).root.position;
      const barrel = IS.destructibles.find((d) => d.alive && d.box.containsPoint(new pr.constructor(pr.x, pr.y + 0.1, pr.z)));
      await goNear([pr.x, pr.y, pr.z], 1.0); await sleep(300);
      const ps = IS.getPromptState(), early = ps.visible && ps.targetId === p.def.id;
      for (let i = 0; i < 10 && barrel && barrel.alive; i++) { await click(0); await sleep(450); }
      const r = await interact(p.def.id, () => (IS.getState().collected || []).includes(p.def.id)); await sleep(300);
      const got = (IS.getState().collected || []).includes(p.def.id);
      return { ok: !early && barrel && !barrel.alive && got, info: `${p.def.id} in ${barrel ? barrel.id : '?'}: prompt before breaking ${early}; barrel broken ${barrel && !barrel.alive}; taken ${got}` };
    });
    await step('pull lever_01', async () => {
      const before = (IS.getState().activeLevers || []).length;
      const r = await interact('lever_01', () => (IS.getState().activeLevers || []).length !== before); await sleep(800);
      const after = (IS.getState().activeLevers || []).length;
      return { ok: r.ok && after !== before, info: r.info + `; active levers ${before} -> ${after}` };
    });
    await step('Priests Key', async () => {
      const r = await interact('priests_key_01', () => (IS.getState().collected || []).includes('priests_key_01')); await sleep(400);
      return { ok: (IS.getState().collected || []).includes('priests_key_01'), info: r.info };
    });
    await step('Priests Door opens', async () => {
      const isOpen = () => (IS.getState().openDoors || []).includes('priests_01');
      if (isOpen()) return { ok: true, info: 'already open before pressing (opened by the key pickup or a trigger)' };
      const r = await interact('priests_01', isOpen);
      return { ok: isOpen(), info: r.info };
    });
    await step('Flamebook', async () => {
      const has = () => (IS.getState().collected || []).includes('flamebook_01');
      if (has()) return { ok: true, info: 'already collected on the way (touch pickup)' };
      const r = await interact('flamebook_01', has); await sleep(400);
      return { ok: (IS.getState().collected || []).includes('flamebook_01'), info: r.info };
    });

    // ---- Stage C: altar -> 1052_book_1a -> book level -> back with state kept
    stage = 'C';
    const keep = { doors: (IS.getState().openDoors || []).slice(), collected: (IS.getState().collected || []).length };
    // From the level's logic data: the lock that the flamebook opens, the detector on the lowered floor that starts
    // the timer of the level exit to the book level.
    const logic = await (await fetch('/export/levels/ruined_village/logic.json')).json();
    const nodes = logic.nodes, byId = new Map(nodes.map((n) => [n.id, n]));
    const exitNode = nodes.find((n) => n.kind === 'level_exit' && /book/i.test((n.fields || {})['Transition To...'] || ''));
    const timerToExit = exitNode && nodes.find((n) => n.kind === 'timer' && (n.links || []).includes(exitNode.id));
    const floorDetector = timerToExit && nodes.find((n) => n.kind === 'detector' && (n.links || []).includes(timerToExit.id));
    const altarLock = floorDetector && nodes.find((n) => n.kind === 'lock' && (n.links || []).includes(floorDetector.id));
    await step('altar lock opens with the flamebook (book scene)', async () => {
      if (!altarLock) return { ok: false, info: 'lock not found in logic data' };
      await goNear(altarLock.position, 1.2);
      const started = await waitFor(() => c.isPlaying(), 10000);
      const id = c.activeTrack?.id;
      await sceneDone();
      const scene = (byId.get((altarLock.links || []).map((l) => byId.get(l)).find((n) => n && n.kind === 'timer' && n.id !== timerToExit.id)?.links?.[0]) || {}).fields;
      return { ok: started, info: started ? `lock ${altarLock.id} opened, scene ${id}` : `lock ${altarLock.id}: no scene` + (scene ? '' : '') };
    });
    await step('book level loads', async () => {
      const portal = ent('exit_ruined_village_book_01'); if (!portal) return { ok: false, info: 'no portal' };
      { const from = L.time; await waitFor(() => L.time - from > 8, 40000); } // the temple floor slides (7 s of the game's own time) first
      const at = floorDetector ? floorDetector.position : portal.def.position;
      of.placeAtSpawn({ position: [at[0], at[1] + 0.3, at[2]], rotationY: 0 });
      const ok = await waitFor(() => e.activeLevelId === 'ruined_village_book', 30000, 100);
      return { ok, info: ok ? 'book level loaded' : 'still in ' + e.activeLevelId };
    });
    await step('return to the village, state kept', async () => {
      // The book level plays its scene and returns to the village by itself (original flow).
      const t0 = performance.now(); let exit = null;
      while (performance.now() - t0 < 60000 && e.activeLevelId !== 'ruined_village') {
        if (opts.fastScenes && c.isPlaying()) c.skip();
        await sleep(300);
      }
      if (e.activeLevelId !== 'ruined_village') {
        exit = ents().find((x) => x.def.type === 'zone_portal');
        if (exit) of.placeAtSpawn({ position: [exit.def.position[0], exit.def.position[1] + 0.3, exit.def.position[2]], rotationY: 0 });
      }
      const back = await waitFor(() => e.activeLevelId === 'ruined_village', 40000, 500);
      await waitFor(() => ents().length > 0, 30000, 500); await sceneDone(); await sleep(1500);
      const s = IS.getState();
      const doorsKept = keep.doors.every((d) => (s.openDoors || []).includes(d));
      exit = exit || { def: { id: 'automatic return' } };
      const ok = back && doorsKept && (s.collected || []).length >= keep.collected;
      return { ok, info: `back ${back} via ${exit.def.id}; doors kept ${doorsKept}; collected ${(s.collected || []).length}/${keep.collected}` };
    });

    // ---- Stage D: temple
    stage = 'D';
    const plate = (n) => ent(`trigger_pressure_plate_0${n}_01`);
    await step('statue pushed onto plate 02', async () => {
      const pu = (L.pushables || [])[0]; const p2 = plate(2);
      if (!pu || !p2) return { ok: false, info: 'no statue or plate' };
      const sp = pu.ent.root ? pu.ent.root.position : null;
      if (!sp) return { ok: false, info: 'statue has no root' };
      const tgt = p2.def.position;
      const t0 = performance.now();
      while (performance.now() - t0 < 60000 && Math.hypot(sp.x - tgt[0], sp.z - tgt[2]) > 0.6) {
        let dx = tgt[0] - sp.x, dz = tgt[2] - sp.z; const d = Math.hypot(dx, dz); dx /= d; dz /= d;
        const behind = [sp.x - dx * 1.5, sp.y + 0.3, sp.z - dz * 1.5];
        of.placeAtSpawn({ position: behind, rotationY: yawTo(behind, [tgt[0], 0, tgt[2]]) });
        of.facingYaw = of.cameraYaw = yawTo(behind, [tgt[0], 0, tgt[2]]);
        I.pressVirtualKey('KeyW'); await sleep(900); I.releaseVirtualKey('KeyW'); await sleep(150);
      }
      const dist = Math.hypot(sp.x - tgt[0], sp.z - tgt[2]);
      return { ok: dist <= 0.6, info: `statue ${dist.toFixed(2)} m from plate 02 (pushed by walking into it)` };
    });
    await step('side plates + floor ring rises', async () => {
      /* each plate frees its neighbour (2 lifts 3, 3 lifts 1, 1 lifts 2): with the statue on 2, first 3, then 1 */ const early = (L.getState().counters || {})['441'] === 0;
      for (const n of [3, 1]) { const p = plate(n); if (p) { of.placeAtSpawn({ position: [p.def.position[0], p.def.position[1] + 0.2, p.def.position[2]], rotationY: 0 }); await sleep(1500); } }
      const counter = () => (L.getState().counters || {})['441'];
      const ok = await waitFor(() => counter() === 0, 8000);
      return { ok: ok && !early, info: (early ? 'SOLVED BY THE STATUE ALONE; ' : '') + 'counter 441 = ' + counter() + '; plates down ' + JSON.stringify(L.getState().platesDown) };
    });
    await step('save mid-temple and reload', async () => {
      // Paused from the save to the comparison: a mover still running at the save (the floor ring a hair short of its
      // end) would otherwise finish during the wait after loading and look like a difference.
      e.setPaused(true);
      const before = { logic: JSON.stringify(L.getState()), is: JSON.stringify(IS.getState()), inv: JSON.stringify(inv.getState()) };
      const saved = e.saveGame('quick');
      const loaded = saved && await e.loadGame('quick');
      e.setPaused(true);
      await waitFor(() => ents().length > 0, 30000, 500); await sleep(2500);
      const after = { logic: JSON.stringify(L.getState()), is: JSON.stringify(IS.getState()), inv: JSON.stringify(inv.getState()) };
      e.setPaused(false);
      const same = Object.keys(before).filter((k) => before[k] !== after[k]);
      // Which values differ (path: before -> after), so a mover still running at the save shows as such.
      const paths = [];
      const walk = (x, y, p) => {
        if (paths.length > 12) return;
        if (typeof x !== 'object' || x === null || typeof y !== 'object' || y === null) {
          if (JSON.stringify(x) !== JSON.stringify(y)) paths.push(`${p}: ${JSON.stringify(x)} -> ${JSON.stringify(y)}`.slice(0, 120));
          return;
        }
        for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], `${p}.${k}`);
      };
      for (const k of same) walk(JSON.parse(before[k]), JSON.parse(after[k]), k);
      return { ok: saved && loaded && same.length === 0, info: `saved ${saved}, loaded ${loaded}; differs: ${same.join(',') || 'nothing'} ${paths.join(' | ')}` };
    });
    await step("Heron's Soul Crystal", async () => {
      window.__ptMoversBefore = JSON.stringify(L.getState().movers || {});
      const r = await interact('heron_s_soul_crystal_01', () => (IS.getState().collected || []).includes('heron_s_soul_crystal_01')); await sleep(600);
      return { ok: (IS.getState().collected || []).includes('heron_s_soul_crystal_01'), info: r.info };
    });
    await step('stairs and lift move', async () => {
      const t = ent('trigger_herons_soul_crystal_01');
      if (t) { of.placeAtSpawn({ position: [t.def.position[0], t.def.position[1], t.def.position[2]], rotationY: 0 }); }
      const before = JSON.parse(window.__ptMoversBefore || '{}');
      const changed = () => { const now = L.getState().movers || {}; return Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(before[k])); };
      // The movers a timer of the crystal's chain moves (logic data: five stair pieces; a sixth is only shown).
      const stairTimer = nodes.find((n) => n.kind === 'timer' && (n.links || []).length >= 4 && (n.links || []).every((l) => byId.get(l)?.kind === 'mover' && /stair/i.test(byId.get(l).class || '')));
      const want = stairTimer ? stairTimer.links.length : 5;
      await waitFor(() => changed().length >= want, 40000, 500); // the stair pieces lower one after another
      const moved = changed();
      return { ok: moved.length >= want, info: `${moved.length}/${want} stair movers changed after the crystal: ${moved.join(',')}` };
    });
    await step('death in a death zone -> continue from checkpoint', async () => {
      await waitFor(() => e.checkpoint && e.checkpoint.valid, 6000);
      if (!e.checkpoint.valid) return { ok: false, info: 'no checkpoint recorded' };
      const at = e.checkpoint.position.slice(), invBefore = JSON.stringify(inv.getState());
      const zone = nodes.find((n) => n.kind === 'fire' && /death/i.test(n.class || '')) || null;
      if (!zone) return { ok: false, info: 'no death zone in logic data' };
      of.placeAtSpawn({ position: [zone.position[0], zone.position[1] + 0.2, zone.position[2]], rotationY: 0 });
      const died = await waitFor(() => CS.isDead(), 10000);
      if (!died) return { ok: false, info: `standing in death zone ${zone.id}: still alive, hp ${hp()}` };
      await sleep(800);
      e.continueFromCheckpoint(); await sleep(1500);
      const f = feet(), d = Math.hypot(f.x - at[0], f.z - at[2]);
      const kept = JSON.stringify(inv.getState()) === invBefore;
      return { ok: d < 2 && kept && !CS.isDead(), info: `died in ${zone.id}; continued ${d.toFixed(2)} m from the checkpoint; inventory kept ${kept}; hp ${hp()}` };
    });

    // ---- Stage E: Arokh
    stage = 'E';
    await step('detector 454 enabled, 201 arokh awakening plays', async () => {
      // Logic data: the scene detector starts disabled; a detector on the ground below it switches it on.
      const sceneDet = nodes.find((n) => n.kind === 'detector' && (n.fields || {})['Initial State'] === 1 && (n.fields || {}).Task === 6);
      const enabler = sceneDet && nodes.find((n) => n.kind === 'detector' && (n.links || []).includes(sceneDet.id));
      if (!sceneDet || !enabler) return { ok: false, info: 'scene detector or its enabler not in logic data' };
      of.placeAtSpawn({ position: [enabler.position[0], enabler.position[1] + 0.2, enabler.position[2]], rotationY: 0 });
      await waitFor(() => !(L.getState().disabled || []).includes(sceneDet.id), 8000, 200);
      const enabled = !(L.getState().disabled || []).includes(sceneDet.id);
      const p = sceneDet.position;
      if (!c.isPlaying()) of.placeAtSpawn({ position: [p[0], p[1], p[2]], rotationY: 0 });
      const started = await waitFor(() => c.isPlaying(), 8000);
      const id = c.activeTrack?.id; await sceneDone();
      return { ok: started && /arokh/.test(id || ''), info: `detector ${sceneDet.id} enabled by ${enabler.id}: ${enabled}; scene ${id || 'none'}` };
    });
    await step('level exit fires after the scene (Wartok Canyons)', async () => {
      // Logic data: the exit is sent by a detector whose box holds the spot where the scene leaves Arokh, so the
      // level ends right after the awakening.
      // The level may already have changed (the exit fires as the scene ends): then Wartok Canyons is loaded.
      if (e.activeLevelId === 'wartok_canyons') return { ok: true, info: 'Wartok Canyons loaded' };
      const ex = ent('exit_wartok_canyons_01'); if (!ex) return { ok: false, info: 'no exit' };
      const by = (ex.def.params || {}).triggeredBy || [];
      const fired = await waitFor(() => by.some((t) => (IS.getState().firedTriggers || []).includes(t)) || e.activeLevelId === 'wartok_canyons', 8000);
      return { ok: fired, info: fired ? `exit sent by ${by.join(',')}` + (e.activeLevelId === 'wartok_canyons' ? ', Wartok Canyons loaded' : ' ("not part of this build": level frozen in 5B)') : 'exit not sent' };
    });
    await step('mount Arokh', async () => { await waitFor(() => e.levelPlaced && !c.isPlaying(), 90000); /* the ride into the next level: loading alone can take the 8 s below */
      const a = e.flightMode; const p = new a.pos.constructor(); a.getPosition(p);
      if (e.controlModes.getActiveModeId() !== 'flight') {
        await goNear([p.x, p.y, p.z], 2.5);
        await tap('KeyE');
      }
      const ok = await waitFor(() => e.controlModes.getActiveModeId() === 'flight', 8000);
      return { ok, info: 'mode ' + e.controlModes.getActiveModeId() };
    });
    await step('dismount, call Arokh (T) on open ground, mount, take off, fireball, flame', async () => {
      const a = e.flightMode;
      if (e.controlModes.getActiveModeId() === 'flight') {
        await waitFor(() => a.state === 'ground', 30000); // a press during the mount animation is ignored (by design)
        // F2: a press counts as ignored only if Arokh never starts dismounting. The old check waited 3 s of real time
        // for the 0.9 s (game time) dismount, which a throttled page can miss, and then flagged a press that worked.
        for (let i = 0; i < 4 && e.controlModes.getActiveModeId() !== 'on_foot'; i++) {
          const g0 = e.elapsedSec; // game time: a throttled page may run no step for seconds of real time
          await tap('KeyE');
          const took = await waitFor(() => a.state === 'dismounting' || e.controlModes.getActiveModeId() === 'on_foot' ||
            e.elapsedSec - g0 > 1, 20000) && (a.state === 'dismounting' || e.controlModes.getActiveModeId() === 'on_foot');
          if (!took) { window.__ptIgnoredDismounts = (window.__ptIgnoredDismounts || 0) + 1; continue; }
          await waitFor(() => e.controlModes.getActiveModeId() === 'on_foot', 15000);
        }
      }
      if (e.controlModes.getActiveModeId() !== 'on_foot') return { ok: false, info: 'could not dismount: ' + a.state };
      // Open ground: the first village pickup spot with 30 m clear above it.
      const V = a.pos.constructor, hit = { hit: false, distance: 0, point: new V(), normal: new V() };
      const spot = ents().filter((x) => /pickup/.test(x.def.type)).map((x) => x.def.position).find((q) => {
        hit.hit = false; e.collisionWorld.raycast(new V(q[0], q[1] + 2, q[2]), new V(0, 1, 0), 30, hit); return !hit.hit;
      });
      if (!spot) return { ok: false, info: 'no open ground found' };
      of.placeAtSpawn({ position: [spot[0] + 3, spot[1] + 0.3, spot[2]], rotationY: 0 }); await sleep(600);
      // T is a hotkey (read from real key events, not the input state). Note: with &cheats the "awakened?" gate is
      // open anyway, so this checks the call itself, not the gate.
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT', key: 't', bubbles: true }));
      await sleep(80); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyT', key: 't', bubbles: true }));
      const P = new V();
      const came = await waitFor(() => { a.getPosition(P); return P.distanceTo(feet()) < 6.5; }, 25000, 300); // he lands about 6 m away
      if (!came) { a.getPosition(P); return { ok: false, info: `called with T: Arokh still ${P.distanceTo(feet()).toFixed(1)} m away` }; }
      await sleep(1500); a.getPosition(P); await goNear([P.x, P.y, P.z], 2.5); await tap('KeyE');
      if (!(await waitFor(() => e.controlModes.getActiveModeId() === 'flight', 8000))) return { ok: false, info: 'came, but no mount' };
      await waitFor(() => a.state === 'ground', 8000);
      for (let i = 0; i < 3 && a.state !== 'air'; i++) { await tap('Space'); await sleep(1500); }
      const air = a.state === 'air';
      // A fireball costs 5 and energy recharges 10/s, so count balls rather than read energy later.
      const balls = () => (e.fireballs.balls || []).filter((q) => q.sprite && q.sprite.visible).length; // a pool: count the live ones
      const b0 = balls(); let bMax = b0;
      I.pressVirtualMouse(0); for (let i = 0; i < 6; i++) { await sleep(40); bMax = Math.max(bMax, balls()); } I.releaseVirtualMouse(0);
      await sleep(300);
      const e1 = a.energy;
      I.pressVirtualMouse(2); await sleep(1000); I.releaseVirtualMouse(2);
      const e2 = a.energy;
      return { ok: air && bMax > b0 && e2 < e1, info: `${window.__ptIgnoredDismounts ? 'FLAG: dismount E ignored ' + window.__ptIgnoredDismounts + 'x; ' : ''}came on T; state ${a.state}; fireballs ${b0} -> ${bMax}; energy ${e1.toFixed(1)} -> ${e2.toFixed(1)} over 1 s of flame` };
    });

    window.__ptDone = true;
    return out;
  };
})();
