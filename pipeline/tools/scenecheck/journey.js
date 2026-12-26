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
      moved: (id) => { const m = L.movers.get(id); return m && (m.progress > 0 || m.running || m.dir !== 0); },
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

  // The way from the Grotto to the end of the game, level by level, by the real exits.
  window.__journey = async (route) => {
    const T = kit(), { e, L } = T; const here = () => e.worldManager.getCurrentLevel?.()?.id ?? e.currentLevelId ?? e.activeLevelId;
    for (const [from, det, to] of route) {
      if (from === 'volcano') {
        await T.step('volcano: take the Runeblade', async () => { await waitFor(() => here() === from && e.levelPlaced && !!T.ent('runeblade_01') && !T.e.cutscenePlayer.isPlaying(), 90000); /* a slow load: the sword is not there yet */ await T.onFoot(); const n = () => e.inventory.getState(); const had = JSON.stringify(n()).includes('runeblade'); const r = await T.interact('runeblade_01', () => JSON.stringify(n()).includes('runeblade')); return { ok: r.ok && !had, info: r.info }; });
        await T.step('volcano: it opens the way out', async () => { const ok = await waitFor(() => L.enabled.get(1147), 30000); return { ok, info: 'detector 1147 ' + L.enabled.get(1147) }; });
      }
      const ok = await T.step(from + ' -> ' + to + ' (detector ' + det + ')', async () => {
        await waitFor(() => here() === from && e.levelPlaced && !!T.node(det) && !T.e.cutscenePlayer.isPlaying(), 60000); /* the level's name is set long before it is loaded */ await sleep(2500);
        if (T.node(det).fields?.['Detect Which?'] === 1) { // this exit sees only the dragon: through it in the saddle
          const A = e.flightMode, p = T.node(det).position, gone = () => here() !== from || e.restarting || e.leaving; e.arokhAwakened = true; A.reveal(); if (e.controlModes.getActiveModeId() !== 'flight') { A.resume = 'air'; e.controlModes.setMode('flight'); await sleep(400); }
          for (const a of [0, Math.PI / 2]) for (let d = 24; d >= -24 && !gone(); d -= 1.5) { A.state = 'air'; A.velocity.set(0, 0, 0); A.yaw = A.aimYaw = a; A.pos.set(p[0] + Math.sin(a) * d, p[1], p[2] + Math.cos(a) * d); await sleep(50); }
          const over = await waitFor(() => here() === to && e.levelPlaced, 60000); return { ok: over, info: `${from}: ${over ? to + ' loaded, in the saddle' : 'still here'}` };
        }
        await T.onFoot();
        const at = here(); const r = await T.exit(det, to); return { ok: r.ok, info: at + ': ' + r.info + (r.ok ? '' : ', on ' + L.enabled.get(det)) }; });
      if (!ok) break;
      await sleep(3000);
    }
    return T.end();
  };
})();
