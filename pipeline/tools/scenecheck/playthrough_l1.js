// Level 1 playthrough: plays Ruined Village from New Game towards Wartok Canyons through the real game systems
// (interact key, mouse attacks, pickups, triggers, level logic, saves, scenes, Arokh's flight controls).
// Movement shortcut, said in every report: between targets Rynn is placed next to the next target (placeAtSpawn)
// instead of walking the route; everything that happens at a target runs through the normal input and systems.
// No god mode, no cheats that change logic. Scenes play in full unless fastScenes is set (they have their own checks).
//
// Usage (dev server with &cheats, fresh page load of ruined_village):
//   eval(await (await fetch('/export/zz_playthrough_l1.js')).text());
//   __playthroughL1({ fastScenes: true });   // poll window.__pt (steps so far) and window.__ptDone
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
    let stage = 'A';
    const log = (step, ok, info = '') => { out.push({ stage, step, ok: !!ok, info: String(info) }); };
    const ents = () => e.worldManager.getSpawnedEntities();
    const ent = (id) => ents().find((x) => x.def.id === id) || null;
    const feet = () => of.feetPos.clone();
    const tap = async (code) => { I.pressVirtualKey(code); await sleep(80); I.releaseVirtualKey(code); await sleep(80); };
    const click = async (b = 0) => { I.pressVirtualMouse(b); await sleep(80); I.releaseVirtualMouse(b); await sleep(60); };
    const yawTo = (from, to) => Math.atan2(-(to[0] - from[0]), -(to[2] - from[2]));
    // Movement shortcut: stand `dist` m from a point on the side Rynn comes from, facing it.
    const goNear = async (p, dist = 1.4) => {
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
      return waitFor(() => !c.isPlaying(), ms, 300);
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
          of.placeAtSpawn({ position: [q[0] + Math.cos(a) * 2, q[1] + 0.3, q[2] + Math.sin(a) * 2], rotationY: 0 });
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
      while (performance.now() - start < ms && en.hp > 0 && en.state !== 'dead' && !CS.isDead()) {
        const p = en.root.position;
        const f = feet();
        if (Math.hypot(f.x - p.x, f.z - p.z) > 2.2) await goNear([p.x, p.y, p.z], 1.6);
        of.facingYaw = of.cameraYaw = yawTo([f.x, 0, f.z], [p.x, 0, p.z]);
        await click(0); swings++;
        if (hp() < 35 && potions < 4) { await tap('KeyQ'); potions++; }
        await sleep(220);
      }
      const dead = en.hp <= 0 || en.state === 'dead';
      return { ok: dead && !CS.isDead(), info: `${id}: ${dead ? 'defeated' : 'alive hp ' + en.hp} after ${swings} swings, ${potions} potions, player hp ${hp()}` };
    };
    const nearestOf = (type, n = 1) => {
      const f = feet();
      return ents().filter((x) => x.def.type === type && (!type.startsWith('enemy') || (enemy(x.def.id) && enemy(x.def.id).hp > 0)))
        .sort((a, b) => Math.hypot(a.def.position[0] - f.x, a.def.position[2] - f.z) - Math.hypot(b.def.position[0] - f.x, b.def.position[2] - f.z))
        .slice(0, n);
    };
    const step = async (name, fn) => {
      try { const r = await fn(); log(name, r.ok, r.info); return r.ok; } catch (err) { log(name, false, 'ERR ' + err.message); return false; }
    };

    // ---- Stage A: New Game -> 1.1 -> 1.2a -> 1.3 -> control, 0 keys, unarmed, 100 HP
    await step('opening scenes 1.1 -> 1.2a -> 1.3 end', async () => {
      const played = [];
      e.startNewGame('ruined_village'); // the menu's New Game: a direct ?level= load skips the opening scenes
      await sleep(1500);
      const t0 = performance.now();
      while (performance.now() - t0 < 300000) {
        if (c.isPlaying() && c.activeTrack && !played.includes(c.activeTrack.id)) played.push(c.activeTrack.id);
        if (opts.fastScenes && c.isPlaying()) c.skip();
        if (!c.isPlaying() && played.length && performance.now() - t0 > 3000) { await sleep(1500); if (!c.isPlaying()) break; }
        await sleep(250);
      }
      return { ok: played.length >= 3, info: 'played ' + played.join(' > ') + (opts.fastScenes ? ' (skipped through)' : '') };
    });
    await step('start state', async () => {
      const s = inv.getSnapshot ? inv.getSnapshot() : inv.getState();
      const keys = (s.keys || []).length, weapon = inv.getEquippedWeapon();
      const mode = e.controlModes.getActiveModeId();
      const ok = mode === 'on_foot' && keys === 0 && (!weapon || /unarmed/i.test(weapon.name || weapon.id || '')) && hp() === 100;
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
    await step('melee: a Wartok', async () => fight(nearestOf('enemy_wartok')[0]?.def.id));
    await step('melee: a Scavenger', async () => fight(nearestOf('enemy_scavenger')[0]?.def.id));
    await step('pick up a potion', async () => {
      const p = nearestOf('pickup_potion')[0]; if (!p) return { ok: false, info: 'none' };
      const r = await interact(p.def.id, () => (IS.getState().collected || []).includes(p.def.id)); await sleep(300);
      return { ok: r.ok && (IS.getState().collected || []).includes(p.def.id), info: r.info };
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
      await sleep(8000); // the temple floor slides (7 s) first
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
      while (performance.now() - t0 < 25000 && Math.hypot(sp.x - tgt[0], sp.z - tgt[2]) > 0.6) {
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
      for (const n of [1, 3]) { const p = plate(n); if (p) { of.placeAtSpawn({ position: [p.def.position[0], p.def.position[1] + 0.2, p.def.position[2]], rotationY: 0 }); await sleep(1500); } }
      const counter = () => (L.getState().counters || {})['441'];
      const ok = await waitFor(() => counter() === 0, 8000);
      return { ok, info: 'counter 441 = ' + counter() + '; plates down ' + JSON.stringify(L.getState().platesDown) };
    });
    await step('save mid-temple and reload', async () => {
      const before = { logic: JSON.stringify(L.getState()), is: JSON.stringify(IS.getState()), inv: JSON.stringify(inv.getState()) };
      const saved = e.saveGame('quick');
      const loaded = saved && await e.loadGame('quick');
      await waitFor(() => ents().length > 0, 30000, 500); await sleep(2500);
      const after = { logic: JSON.stringify(L.getState()), is: JSON.stringify(IS.getState()), inv: JSON.stringify(inv.getState()) };
      const same = Object.keys(before).filter((k) => before[k] !== after[k]);
      return { ok: saved && loaded && same.length === 0, info: `saved ${saved}, loaded ${loaded}; differs: ${same.join(',') || 'nothing'}` };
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
      await waitFor(() => changed().length >= 6, 40000, 500); // the stair pieces appear and lower one after another
      const moved = changed();
      return { ok: moved.length >= 6, info: `${moved.length} movers changed after the crystal: ${moved.join(',')}` };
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
      const t = ents().find((x) => x.def.type === 'trigger' && Math.hypot(x.def.position[0] - 952, x.def.position[2] - 392) < 8);
      await waitFor(() => !(L.getState().disabled || []).includes(454), 30000, 500);
      const enabled = !(L.getState().disabled || []).includes(454);
      const p = t ? t.def.position : [952, 46, 392];
      of.placeAtSpawn({ position: [p[0], p[1], p[2]], rotationY: 0 });
      const started = await waitFor(() => c.isPlaying(), 8000);
      const id = c.activeTrack?.id; await sceneDone();
      return { ok: started && /arokh/.test(id || ''), info: `454 enabled ${enabled}; scene ${id || 'none'}` };
    });
    await step('mount Arokh', async () => {
      const a = e.flightMode;
      const root = a.root || null;
      const p = a.pos ? [a.pos.x, a.pos.y, a.pos.z] : ent('arokh_01')?.def.position;
      if (!p) return { ok: false, info: 'no Arokh position' };
      await goNear(p, 2.5);
      await waitFor(() => prompt().visible || true, 1000);
      await tap('KeyE');
      const ok = await waitFor(() => e.controlModes.getActiveModeId() === 'flight', 8000);
      return { ok, info: 'mode ' + e.controlModes.getActiveModeId() + (root ? '' : '') };
    });
    await step('flight: take off, fireball, flame', async () => {
      if (e.controlModes.getActiveModeId() !== 'flight') return { ok: false, info: 'not mounted' };
      const a = e.flightMode; await sleep(1500);
      await tap('Space'); await sleep(2500);
      const air = a.state === 'air';
      const e0 = a.energy;
      await click(0); await sleep(600);
      I.pressVirtualMouse(2); await sleep(1200); I.releaseVirtualMouse(2); await sleep(300);
      return { ok: air && a.energy < e0, info: `state ${a.state}, fire energy ${e0?.toFixed?.(1)} -> ${a.energy?.toFixed?.(1)}` };
    });
    await step('exit detector -> Wartok Canyons', async () => {
      const ex = ent('exit_wartok_canyons_01'); if (!ex) return { ok: false, info: 'no exit' };
      const a = e.flightMode;
      if (a.pos) { a.pos.set(ex.def.position[0], ex.def.position[1] + 1, ex.def.position[2]); }
      else of.placeAtSpawn({ position: ex.def.position, rotationY: 0 });
      const t0 = performance.now(); let msg = '';
      while (performance.now() - t0 < 10000 && e.activeLevelId === 'ruined_village') {
        msg = document.body.innerText.match(/not part of this build[^\n]*/i)?.[0] || msg; if (msg) break; await sleep(300);
      }
      const loaded = e.activeLevelId === 'wartok_canyons';
      return { ok: loaded || !!msg, info: loaded ? 'Wartok Canyons loaded' : msg ? 'exit fired: "' + msg + '" (level not in this build)' : 'nothing happened' };
    });

    window.__ptDone = true;
    return out;
  };
})();
