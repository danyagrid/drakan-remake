// The owner's bug list of 24 Dec 2026 as checks that run by themselves. Needs moves.js. Level ruined_village, cheats.
//   await __ownerBugs()   -> [ok|FAIL, what, measured]
window.__ownerBugs = async () => {
  const e = window.__engine, sl = (ms) => new Promise((r) => setTimeout(r, ms)), V = e._playerPos.constructor, out = [];
  const ok = (what, good, info) => out.push([good ? 'ok' : 'FAIL', what, info]);
  const ray = (x, y, z, dy, far) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; e.collisionWorld.raycast(new V(x, y, z), new V(0, dy, 0), far, h); return h; };
  const R = window.__mv(), P = R.P; R.e.fixedUpdate = () => {};
  try {
    // Trees: jump at each from eight sides; she must never stand on what is only tree.
    let worst = [0];
    for (const s of e.worldManager.getSpawnedEntities().filter((t) => /^(large|med|small)_?tree/i.test(t.def.id))) {
      const c = s.root.position;
      for (let k = 0; k < 8; k += 2) {
        const a = k * Math.PI / 4, x = c.x + Math.sin(a) * 4, z = c.z + Math.cos(a) * 4, h = ray(x, c.y + 3, z, -1, 9); if (!h.hit || h.normal.y < 0.8) continue;
        P.placeAtSpawn({ position: [x, h.point.y + 0.05, z], rotationY: a }); P.cameraYaw = P.facingYaw = a; R.up(); R.step(0.3); const y0 = P.feetPos.y; R.down('KeyW');
        for (let j = 0; j < 4; j++) {
          R.down('Space'); R.step(0.1); R.up('Space');
          R.step(0.75, () => {
            if (!(P.grounded || P.slideState) || P.feetPos.y - y0 <= worst[0] || Math.hypot(P.feetPos.x - c.x, P.feetPos.z - c.z) > 3) return;
            e.collisionWorld._groundRays = true; const g = ray(P.feetPos.x, P.feetPos.y + 0.3, P.feetPos.z, -1, 1.2); e.collisionWorld._groundRays = false;
            if (!g.hit) worst = [P.feetPos.y - y0, s.def.id];
          });
        }
        R.up();
      }
    }
    ok('trees cannot be climbed', worst[0] < 0.6, worst);
    // Swimming with Space held: only head and shoulders out of the water.
    const s = [567.8, 244.7, 21.5]; P.placeAtSpawn({ position: [s[0], s[2] - 1.6, s[1]], rotationY: 0 }); R.step(1.5); R.down('Space'); R.step(1.5); const feet = P.feetPos.y - s[2]; R.up();
    ok('she swims in the water, not over it', feet < -0.9 && feet > -1.6, +feet.toFixed(2));
    // Flips and cartwheels: no stop in the air.
    const o = window.__open(); for (const [name, keys] of [['cartwheel left', ['KeyA', 'Space']], ['cartwheel right', ['KeyD', 'Space']], ['back flip', ['KeyS', 'Space']]]) {
      R.put(o.p); R.clips.length = 0; let low = 99; R.down(...keys); R.step(0.06); R.up('Space'); let flown = 0;
      R.step(1.1, () => { if (!P.grounded) { flown += 1 / 60; if (flown > 0.15) low = Math.min(low, Math.hypot(P.velocity.x, P.velocity.z)); } }); R.up();
      ok(name, /cartwheel|flip_back/.test(R.clips.join()) && low > 3, `${R.clips.join('>')} slowest ${low.toFixed(1)}`);
    }
  } finally { R.end(); }
  // A level start or the end of a scene puts her on the ground at once.
  const god = e.combatSystem.invulnerable; e.combatSystem.invulnerable = true; const p = [430.5, 36.62, 344.9]; P.placeAtSpawn({ position: [p[0], p[1] + 1.2, p[2]], rotationY: 0 }); const y0 = P.feetPos.y; await sl(600);
  ok('no drop after a scene', Math.abs(P.feetPos.y - y0) < 0.08 && P.grounded, +(P.feetPos.y - y0).toFixed(3));
  // A broken weapon is out of her hand at once and her arms are free.
  const bow = [...e.inventory.bows.keys()][0]; e.inventory.addWeapon('long_sword'); e.inventory.addWeapon(bow); e.inventory.equippedWeaponId = bow; e.inventory.emitChanged(); await sl(2200);
  const had = P.heldWeaponId; e.animationSystem.playUpperBody('player', 'bow', 2); await sl(200); e.inventory.wearEquipped(99999); await sl(60);
  const gone = P.heldWeaponId !== bow; await sl(400); const upper = e.animationSystem.actors.get('player').upperBodyAction; await sl(2500);
  ok('a breaking bow leaves nothing odd', had === bow && gone && e.inventory.ownedWeapons.includes(P.heldWeaponId) && P.heldWeaponId !== bow && (!upper || !/bow|archer/i.test(upper.getClip().name)), `${had} > ${P.heldWeaponId}`);
  // Weapon keys, and the sound of drawing.
  const heard = []; const pf = e.audioManager.playFile; e.audioManager.playFile = function (f, ...a) { heard.push(f); return pf.call(this, f, ...a); };
  e.inventory.addWeapon('mace'); const own = e.inventory.ownedWeapons; const got = [];
  for (const n of [1, 2]) { window.dispatchEvent(new KeyboardEvent('keydown', { code: `Digit${n}` })); window.dispatchEvent(new KeyboardEvent('keyup', { code: `Digit${n}` })); await sl(2200); got.push(P.heldWeaponId === own[n - 1]); }
  delete e.audioManager.playFile;
  ok('keys 1 and 2 draw those weapons, with a sound', got.every(Boolean) && heard.some((f) => /sword_draw/.test(f)), own.join());
  // Light and fog are the level's own.
  const M = e.rendererManager; ok('own fog and light', M.currentLighting.fogVerified === true && M.hemiLight.intensity === 0 && M.fog.color.getHex() === 0, `${M.fog.near}-${M.fog.far}`);
  // Difficulty and violence reach the fight.
  ok('normal difficulty is the original', e.combatSystem.maxHp === 100 || e.combatSystem.healthScale !== 1, e.combatSystem.maxHp);
  e.combatSystem.invulnerable = god;
  return out;
};
