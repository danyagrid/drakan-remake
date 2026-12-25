// Level 2 (Wartok Canyons) and Level 3 (Grimstone Mines) playthroughs: every step on the way through the level, by the
// real game systems (interact key, keys in the pocket, detectors, locks, levers, movers, ropes, scenes, level exits).
// Movement shortcut, as in playthrough_l1.js: Rynn is placed next to the next target instead of walking there. So this
// proves the scripts, not that every path can be walked. Enemies are not fought here unless a script needs their death;
// that death is dealt as damage to the creature, said in the step's text. Rynn is kept from dying (enemies near a target).
//
// Usage (dev server with &cheats&bgtick):
//   (0,eval)(await (await fetch(<this file>)).text());
//   __playthroughL2();   on ?level=wartok_canyons      __playthroughL3();   on ?level=mines
// Result: window.__pt = [{ step, ok, info }], window.__ptDone = true when finished.
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (cond, ms, every = 100) => {
    const end = performance.now() + ms;
    while (performance.now() < end) { try { if (cond()) return true; } catch { /* not there yet */ } await sleep(every); }
    try { return !!cond(); } catch { return false; }
  };
  const kit = () => {
    const e = window.__engine, I = e.input, of = e.onFootMode, IS = e.interactableSystem, L = e.levelLogic, c = e.cutscenePlayer;
    const out = window.__pt = []; window.__ptDone = false;
    const T = {
      e, IS, L, out, sleep, waitFor,
      step: async (name, fn) => {
        try { const r = await fn(); out.push({ step: name, ok: !!r.ok, info: String(r.info ?? '') }); return r.ok; }
        catch (err) { out.push({ step: name, ok: false, info: 'ERR ' + err.message }); return false; }
      },
      ent: (id) => e.worldManager.getSpawnedEntities().find((x) => x.def.id === id) || null,
      node: (id) => L.nodes.get(id),
      feet: () => of.feetPos.clone(),
      tap: async (code) => { I.pressVirtualKey(code); await sleep(140); I.releaseVirtualKey(code); await sleep(80); },
      put: async (p, yaw = 0, ms = 350) => { of.placeAtSpawn({ position: [p[0], p[1] + 0.3, p[2]], rotationY: yaw }); of.facingYaw = of.cameraYaw = yaw; await sleep(ms); },
      onFoot: async () => { if (e.controlModes.getActiveModeId() !== 'on_foot') { e.controlModes.setMode('on_foot'); await sleep(300); } },
      // Walk through a detector: from one side of its middle to the other, along its own forward and then back.
      cross: async (nodeId, done, ms = 4000) => {
        const n = T.node(nodeId), p = n.position, yaw = n.rotation ? n.rotation[1] : 0;
        for (const a of [yaw, yaw + Math.PI, yaw + Math.PI / 2, yaw - Math.PI / 2]) {
          for (const d of [-9, -4, -1.5, 0, 1.5, 4, 9]) {
            await T.put([p[0] + Math.sin(a) * d, p[1], p[2] + Math.cos(a) * d], a, 220);
            of.feetPos.y = p[1]; await sleep(130);
            if (done()) return true;
          }
        }
        return waitFor(done, ms);
      },
      // Fly Arokh through a detector that notices only him: in the saddle in the air, from 40 m before its middle to 40 m behind.
      fly: async (nodeId, done, ms = 4000) => {
        const f = e.flightMode, n = T.node(nodeId), p = n.position, yaw = n.rotation ? n.rotation[1] : 0;
        if (!f.root) return false;
        if (e.controlModes.getActiveModeId() !== 'flight') { f.resume = 'air'; e.controlModes.setMode('flight'); await sleep(300); }
        for (const a of [yaw, yaw + Math.PI / 2]) for (const way of [1, -1]) for (let d = -40; d <= 40; d += 4) {
          f.velocity.set(0, 0, 0); f.pos.set(p[0] + Math.sin(a) * d * way, p[1] - 1, p[2] + Math.cos(a) * d * way); await sleep(60);
          if (done()) return true;
        }
        return waitFor(done, ms);
      },
      interact: async (id, done, reach = [1.4, 0.9, 1.1]) => {
        const x = T.ent(id); if (!x) return { ok: false, info: 'no entity ' + id };
        const q = () => { const v = x.root.getWorldPosition(x.root.position.clone()); return [v.x, v.y, v.z]; };
        let seen = '';
        for (const dy of [0, -1.2, -0.6, 0.6]) for (const d of reach) for (const a of [0, 1.57, 3.14, 4.71]) {
          const p = q();
          await T.put([p[0] + Math.sin(a) * d, p[1] + dy, p[2] + Math.cos(a) * d], a, 260);
          const pr = IS.getPromptState();
          if (done()) return { ok: true, info: 'by coming close' };
          if (!pr.visible || pr.targetId !== id) continue;
          seen = pr.text; await T.tap('KeyE');
          if (await waitFor(done, 1800)) return { ok: true, info: `prompt "${seen}"` };
        }
        return { ok: done(), info: seen ? `pressed E ("${seen}"), no effect` : 'no prompt' };
      },
      // Which scenes ran since the start, skipped as a player may skip them.
      scenes: [],
      scene: async (id, ms = 8000) => {
        const ok = await waitFor(() => T.scenes.includes(id), ms);
        await waitFor(() => !c.isPlaying() && e.sceneDepth === 0, 60000);
        return ok;
      },
      open: (id) => IS.getState().openDoors.includes(id),
      has: (cls) => e.inventory.getState().keys.some((k) => k.id === cls) || e.inventory.carries?.(cls),
      moved: (id) => { const m = L.movers.get(id); return m && (m.progress !== 0 || m.running || m.dir !== 0); },
      shape: (id) => e.effects.shapes.get(id),
    };
    T.watch = setInterval(() => {
      if (!c.isPlaying()) return;
      const id = c.activeTrack?.id; if (id && !T.scenes.includes(id)) T.scenes.push(id);
      c.skip();
    }, 120);
    e.combatSystem.invulnerable = true;
    T.end = () => { clearInterval(T.watch); window.__ptDone = true; return out; };
    // A level exit really loads the next level, and only a real change of level counts.
    T.exit = async (det, level) => {
      const ok = await T.cross(det, () => e.worldManager.getCurrentLevel?.()?.id === level || e.currentLevelId === level || e.activeLevelId === level, 45000);
      return { ok, info: ok ? level + ' loaded' : 'still here' };
    };
    return T;
  };

  window.__ptKit = kit; // the later levels' scripts use it too (playthrough_l4.js)
  window.__playthroughL2 = async () => {
    const T = kit(), { e, IS, L } = T;
    await T.step('start in the saddle, dismount', async () => {
      const at = e.controlModes.getActiveModeId();
      for (let i = 0; i < 6 && e.controlModes.getActiveModeId() === 'flight'; i++) { await T.tap('KeyE'); await sleep(2000); }
      const ok = at === 'flight' && e.controlModes.getActiveModeId() === 'on_foot';
      await T.onFoot(); return { ok, info: `${at} -> ${e.controlModes.getActiveModeId()}` };
    });
    await T.step('farmer: first scene leaves the mine key', async () => {
      await T.cross(219, () => T.scenes.includes('349_magicfarmer_1')); const ok = await T.scene('349_magicfarmer_1');
      return { ok: ok && T.ent('mine_key_01')?.root.visible, info: `scene ${ok}, key visible ${T.ent('mine_key_01')?.root.visible}` };
    });
    await T.step('take the mine key', () => T.interact('mine_key_01', () => IS.getState().collected.includes('mine_key_01')));
    await T.step('its lock opens the spider cave', async () => {
      const n = T.node(239); await T.put([n.position[0], n.position[1] - 1.4, n.position[2]]);
      for (const a of [0, 1.57, 3.14, 4.71]) { await T.put([n.position[0] + Math.sin(a), n.position[1] - 1.2, n.position[2] + Math.cos(a)], a, 300); if (T.open('spider_cave_door_01')) break; await T.tap('KeyE'); if (await waitFor(() => T.open('spider_cave_door_01'), 700)) break; }
      return { ok: T.open('spider_cave_door_01'), info: 'door open ' + T.open('spider_cave_door_01') };
    });
    await T.step('farmer: second meeting before the cave is done', async () => {
      const ok = await T.cross(802, () => T.scenes.includes('369_magicfarmer_2')) || await T.cross(801, () => T.scenes.includes('369_magicfarmer_2'));
      return { ok: await T.scene('369_magicfarmer_2', 500) || ok, info: T.scenes.join(', ') };
    });
    await T.step('spider cave reached, farmer: last scene leaves the rune', async () => {
      await T.cross(887, () => L.enabled.get(800) === true || L.done.has(887));
      await T.cross(800, () => T.scenes.includes('373_magicfarmer_3')); const ok = await T.scene('373_magicfarmer_3', 500);
      return { ok: ok && T.ent('rune_of_stone_01')?.root.visible, info: `scene ${ok}, rune visible ${T.ent('rune_of_stone_01')?.root.visible}` };
    });
    await T.step('take the rune of stone', () => T.interact('rune_of_stone_01', () => IS.getState().collected.includes('rune_of_stone_01')));
    await T.step('rune in the secret keyhole: rock opens, the ground moves (Scavenger Caves)', async () => {
      const n = T.node(904), s = T.shape(905);
      for (const a of [0, 1.57, 3.14, 4.71]) { await T.put([n.position[0] + Math.sin(a) * 1.1, n.position[1] - 1.3, n.position[2] + Math.cos(a) * 1.1], a, 350); if (s.running) break; await T.tap('KeyE'); if (await waitFor(() => s.running, 700)) break; }
      const ran = s.running || s.time > 0; await waitFor(() => !s.running, 9000);
      return { ok: ran && s.time >= 5 && T.open('secret_rock_01'), info: `ground ${s.time.toFixed(1)} of 5 s, rock open ${T.open('secret_rock_01')}` };
    });
    await T.step('warrior scene', async () => { await T.cross(241, () => T.scenes.includes('322_newwarrior')); return { ok: await T.scene('322_newwarrior', 500), info: '' }; });
    await T.step('lever 1 stops its machine', () => T.interact('lever_01', () => IS.getState().activeLevers.includes('lever_01') || T.moved(146)));
    await T.step('lever 3 opens troll gate 2', async () => { const r = await T.interact('lever_03', () => IS.getState().activeLevers.includes('lever_03')); const ok = await waitFor(() => T.open('trollgate_02'), 6000); return { ok: r.ok && ok, info: r.info + `, gate open ${ok}` }; });
    await T.step('crank raises portcullis 1', () => T.interact('crank_01', () => T.open('portcullis_01')));
    await T.step('lever 5 opens portcullis 2', () => T.interact('lever_05', () => T.open('portcullis_02')));
    await T.step('take the east cave key', () => T.interact('east_cave_entrance_key_01', () => IS.getState().collected.includes('east_cave_entrance_key_01')));
    await T.step('it opens Rynn\'s door', async () => {
      const n = T.node(894);
      for (const a of [0, 1.57, 3.14, 4.71]) { await T.put([n.position[0] + Math.sin(a) * 1.1, n.position[1] - 1.3, n.position[2] + Math.cos(a) * 1.1], a, 350); if (IS.getState().unlockedDoors.includes('rynn_door_01')) break; await T.tap('KeyE'); await sleep(500); }
      if (!T.open('rynn_door_01')) await T.interact('rynn_door_01', () => T.open('rynn_door_01'));
      return { ok: T.open('rynn_door_01'), info: 'open ' + T.open('rynn_door_01') };
    });
    await T.step('take the power crystal', () => T.interact('power_crystal_tunneler_01', () => IS.getState().collected.includes('power_crystal_tunneler_01')));
    await T.step('it starts the tunnelling machine, the wall breaks open (Troll Mines)', async () => {
      const n = T.node(485), s = T.shape(484);
      for (const a of [0, 1.57, 3.14, 4.71]) { await T.put([n.position[0] + Math.sin(a) * 1.3, n.position[1] - 1.3, n.position[2] + Math.cos(a) * 1.3], a, 350); if (T.moved(154)) break; await T.tap('KeyE'); if (await waitFor(() => T.moved(154), 600)) break; }
      const drove = T.moved(154); await T.put([n.position[0] - 14, n.position[1], n.position[2]], 0, 200);
      const ok = await waitFor(() => s.time >= s.times[0], 30000);
      return { ok, info: `machine ${drove}, ground ${s.time.toFixed(1)} of ${s.times[0]} s` };
    });
    await T.step('lever 2 calls the blade dragon', async () => {
      const r = await T.interact('lever_02', () => IS.getState().activeLevers.includes('lever_02'));
      await sleep(600); const boss = [...(e.enemyDragons.flyers ?? [])].find((f) => f.id === 'boss_blade_dragon_01' || f.ent?.def.id === 'boss_blade_dragon_01');
      await T.cross(1409, () => L.done.has(1409) || L.timers.get(1420)?.running);
      const woke = await waitFor(() => e.enemyDragons.getWokenIds().includes('boss_blade_dragon_01'), 11000);
      return { ok: r.ok && woke, info: `lever ${r.ok}, boss known ${!!boss}, awake ${woke}` };
    });
    await T.step('its death turns the ground into the quickening place and shows the power-up (death dealt by the test)', async () => {
      e.enemyDragons.receiveMessage('boss_blade_dragon_01', 5);
      const s = T.shape(1416); const ran = await waitFor(() => s.running || s.time > 0, 9000);
      const ok = await waitFor(() => T.ent('poison_gas_quickening_power_up_01')?.root.visible, 14000);
      return { ok: ran && ok, info: `ground moves ${ran}, power-up visible ${ok}` };
    });
    await T.step('Arokh takes it: the quickening scene, poison breath', async () => {
      const n = T.node(1471); L.dragonAt(e.onFootMode.feetPos.clone().set(...n.position), 4);
      const ok = await T.scene('434_quickening', 6000);
      return { ok, info: T.scenes.join(', ') };
    });
    await T.step('way out: Grimstone Mines loads', () => T.exit(1428, 'mines'));
    return T.end();
  };

  window.__playthroughL3 = async () => {
    const T = kit(), { e, IS, L } = T;
    await T.onFoot();
    const lever = (id) => T.interact(id, () => IS.getState().activeLevers.includes(id));
    await T.step('interrogation scene', async () => { await T.cross(430, () => T.scenes.includes('23_interrogation')); return { ok: await T.scene('23_interrogation', 500), info: '' }; });
    await T.step('lever 1 opens portcullis 1', async () => { const r = await lever('lever_01'); const ok = await waitFor(() => T.open('portcullis_01') || T.moved(70), 8000); return { ok: r.ok && ok, info: `${r.info}, portcullis ${T.open('portcullis_01')}` }; });
    await T.step('lever 5 turns the wheel and opens the prison', async () => { const r = await lever('lever_05'); return { ok: r.ok && await waitFor(() => T.moved(263), 5000), info: r.info }; });
    await T.step('lever 3 moves the spike traps', async () => { const r = await lever('lever_03'); return { ok: r.ok && await waitFor(() => T.moved(298) || T.moved(1046) || T.moved(435), 5000), info: r.info }; });
    await T.step('lever 6 opens portcullis 3', async () => { const r = await lever('lever_06'); return { ok: r.ok && await waitFor(() => T.open('portcullis_03'), 5000), info: r.info }; });
    await T.step('lever 4 lifts the platform on its ropes', async () => {
      const r = await lever('lever_04'), rope = L.ropes.find((x) => x.node.id === 177);
      const ok = await waitFor(() => rope && (rope.changing || Math.abs(rope.offset) > 0.5), 6000); await sleep(2500);
      return { ok: r.ok && ok, info: `${r.info}, rope ${rope?.offset.toFixed(2)} m` };
    });
    await T.step('take the crusher key', () => T.interact('crusher_key_01', () => IS.getState().collected.includes('crusher_key_01')));
    await T.step('it opens the crusher door', async () => {
      const n = T.node(402);
      for (const a of [0, 1.57, 3.14, 4.71]) { await T.put([n.position[0] + Math.sin(a) * 1.1, n.position[1] - 1.3, n.position[2] + Math.cos(a) * 1.1], a, 350); if (IS.getState().unlockedDoors.includes('rock_crusher_door_01')) break; await T.tap('KeyE'); await sleep(500); }
      if (!T.open('rock_crusher_door_01')) await T.interact('rock_crusher_door_01', () => T.open('rock_crusher_door_01'));
      return { ok: T.open('rock_crusher_door_01'), info: 'open ' + T.open('rock_crusher_door_01') };
    });
    await T.step('lever 2 runs the great machine', async () => { const r = await lever('lever_02'); return { ok: r.ok && await waitFor(() => [22, 48, 49, 50, 51].some((i) => T.moved(i)), 5000), info: r.info }; });
    await T.step('the bridge drops on its cable', async () => {
      const rope = L.ropes.find((x) => x.node.id === 182); await T.cross(197, () => rope.state === 2 || rope.fallen > 0 || rope.dropTimer > 0);
      const ok = await waitFor(() => rope.fallen > 0, 9000); let was = -1; while (rope.fallen !== was) { was = rope.fallen; await sleep(700); } return { ok: ok && was > 1, info: `fell ${rope.fallen.toFixed(2)} m, state ${rope.state}` };
    });
    await T.step('the four release levers', async () => {
      const got = []; for (const id of ['release_lever_01', 'release_lever_02', 'release_lever_03', 'release_lever_04']) { const r = await lever(id); got.push(`${id.slice(-2)} ${r.ok ? 'ok' : r.info}`); }
      return { ok: got.every((g) => g.endsWith('ok')), info: got.join('; ') + `; counter ${L.counters.get(166)}` };
    });
    await T.step('all force fields go down', async () => { const f = [53, 232, 786].map((i) => L.fields.find((x) => x.node?.id === i)); const ok = await waitFor(() => f.every((x) => x && x.fading >= 0 || !x), 5000); return { ok, info: f.map((x) => x ? x.fading.toFixed(1) : 'gone').join(', ') }; });
    await T.step('the crystal drops from its cable', async () => { const rope = L.ropes.find((x) => x.node.id === 47); await waitFor(() => rope.fallen > 0, 25000); let was = -1; while (rope.fallen !== was) { was = rope.fallen; await sleep(700); } return { ok: was > 1, info: `counter ${L.counters.get(779)}, fell ${rope.fallen.toFixed(2)} m, state ${rope.state}` }; });
    await T.step('the hider scene', async () => { await T.cross(417, () => T.scenes.includes('148_hider')); return { ok: await T.scene('148_hider', 3000), info: T.scenes.join(', ') }; });
    await T.step('way out: the Grotto loads', () => T.exit(233, 'grotto'));
    return T.end();
  };
})();
