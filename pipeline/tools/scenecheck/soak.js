// Endurance: the WHOLE game step (not only Rynn's) with random keys at places where something is: creatures, things to take, levers, doors, triggers.
// Needs boot.js, goto.js.   __soak(['mines', ...], { places: 40, secs: 6, seed: 1 })   result in window.__soakOut / __soakDone. Nothing is saved.
// Reports: throws, numbers that are not finite, steps over 250 ms, controls that stay off with no scene on, deaths by place, growth of the scene and of the body list.
window.__soak = async (levels, o = {}) => {
  const e = window.__engine, P = e.onFootMode, I = P.input, z = (ms) => new Promise((r) => setTimeout(r, ms)), V = e._playerPos.constructor;
  let seed = o.seed ?? 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
  const out = window.__soakOut = []; window.__soakDone = false;
  const held = new Set(), pressed = new Set(); let click = false, guard = false; const real = {};
  const keys = ['KeyW', 'KeyW', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'AltLeft', 'Space', 'KeyC', 'KeyE', 'KeyE', 'KeyE', 'KeyV', 'KeyT', 'MOUSE', 'MOUSE', 'MOUSE'];
  const proto = Object.getPrototypeOf(e).fixedUpdate, err = [], ce = console.error; console.error = (...a) => { err.push(a.map(String).join(' ').slice(0, 300)); };
  const lost = (x) => err.push('page: ' + String(x.reason?.stack ?? x.message).slice(0, 300)); window.addEventListener('error', lost); window.addEventListener('unhandledrejection', lost);
  const size = () => { let n = 0; e.rendererManager.scene.traverse(() => n++); return { nodes: n, bodies: e.collisionWorld.chunks.size, geometries: e.rendererManager.renderer.info.memory.geometries, textures: e.rendererManager.renderer.info.memory.textures }; };
  for (const level of levels) {
    const r = { level, steps: 0, deaths: {}, bad: [], errors: [] }; out.push(r);
    try {
      // The walk before may have left through an exit INTO this level: its id is set long before it is loaded, and the run then counted 0 steps as fine.
      if (e.activeLevelId !== level || o.reload || !e.levelPlaced || e.restarting || out.at(-2)?.left?.[1] === level) await __goto(level);
      for (const k of ['isKeyDown', 'wasKeyPressed', 'wasMousePressed', 'isMouseDown']) real[k] = I[k];
      I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = (c) => pressed.has(c); I.wasMousePressed = (b) => b === 0 && click; I.isMouseDown = (b) => b === 2 && guard;
      e.fixedUpdate = () => {}; r.before = size(); let off = 0;
      const spots = [...e.enemyManager.getEnemies().map((x) => ['creature ' + (x.id ?? ''), x.position]), ...e.worldManager.getSpawnedEntities().filter((x) => x.root.visible && /pick|lever|door|chest|barrel|button|crank|detector|trigger|key/i.test(x.def.id + x.def.type)).map((x) => [x.def.id, x.root.position])];
      for (let n = 0; n < (o.places ?? 40) && spots.length; n++) {
        const [name, at] = pick(spots), a = rnd() * 6.28, trail = [];
        const spot = new V(at.x + Math.cos(a) * 1.8, at.y + 0.3, at.z + Math.sin(a) * 1.8); if (!e.combatSystem.isDead?.()) P.placeAtSpawn({ position: spot.toArray(), rotationY: Math.atan2(at.x - spot.x, at.z - spot.z) + Math.PI });
        for (let s = 0; s < (o.secs ?? 6) * 60; ) {
          const combo = []; for (let k = 0; k < 1 + rnd() * 3; k++) combo.push(pick(keys)); if (rnd() < 0.1) guard = !guard;
          for (const c of combo) { if (c === 'MOUSE') click = true; else { if (!held.has(c)) pressed.add(c); held.add(c); } } trail.push(combo.join('+')); if (trail.length > 5) trail.shift();
          for (let k = 0; k < 6 + rnd() * 40; k++, s++) {
            const t = performance.now();
            try { proto.call(e, 1 / 60); } catch (x) { if (r.bad.length < 12) r.bad.push(['threw', String(x.stack).slice(0, 400), name, [...trail]]); }
            const ms = performance.now() - t; if (ms > 250 && r.bad.length < 12) r.bad.push(['slow', Math.round(ms), name, [...trail]]);
            pressed.clear(); click = false; r.steps++;
            const f = P.feetPos; if (![f.x, f.y, f.z, P.velocity.x, P.velocity.y, P.velocity.z, P.facingYaw].every(Number.isFinite)) { if (r.bad.length < 12) r.bad.push(['not a number', name, [...trail]]); P.placeAtSpawn({ position: spot.toArray(), rotationY: 0 }); }
          }
          if (rnd() < 0.7) held.clear();
          await z(0); if (e.activeLevelId !== level) break;
          for (let i = 0; i < 200 && (e.cutscenePlayer.isPlaying() || e.sceneDepth > 0); i++) { if (e.cutscenePlayer.isPlaying()) e.cutscenePlayer.skip(); await z(50); }
          if (e.sceneDepth > 0) { r.bad.push(['scene never ends', name]); break; }
        }
        held.clear(); guard = false;
        if (e.activeLevelId !== level) { r.left = [name, e.activeLevelId]; break; }
        const dead = e.combatSystem.hp <= 0; if (dead) { r.deaths[name] = (r.deaths[name] ?? 0) + 1; for (let i = 0; i < 400; i++) proto.call(e, 1 / 60); e.continueFromCheckpoint(); await z(50); if (e.combatSystem.hp <= 0) { r.bad.push(['still dead after continue', name]); break; } }
        for (let i = 0; i < 120 && e.soulReturn?.phase !== 'none' && e.soulReturn?.phase; i++) await z(100); // rising takes real time, the steps here run faster
        off = !dead && e.controlModes.enabled === false ? off + 1 : 0; if (off === 3) r.bad.push(['controls stay off', name]);
      }
      held.clear(); r.after = size(); if (!r.steps) r.bad.push(['nothing was run', spots.length]);
    } catch (x) { r.bad.push(['check broke', String(x.stack).slice(0, 400)]); }
    for (const k in real) delete I[k]; delete e.fixedUpdate; r.errors = [...new Set(err)].slice(0, 6); err.length = 0;
  }
  console.error = ce; window.removeEventListener('error', lost); window.removeEventListener('unhandledrejection', lost); window.__soakDone = true; return out;
};
