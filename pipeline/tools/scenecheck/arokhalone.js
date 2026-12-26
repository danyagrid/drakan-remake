// Arokh without his rider: does he fight what comes near him, follow Rynn, bite from the ground, and complain when she strikes him?
// __arokhAlone(id?) puts him (and Rynn 4 m beside him) 11 m from a living creature of the level that is running.
(() => {
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const e = () => window.__engine;
  window.__arokhAlone = async (id) => {
    const eng = e(), F = eng.flightMode, out = { level: eng.activeLevelId, said: [] };
    const say = F.say.bind(F);
    F.say = (f, c) => { if (!/Flap/.test(f)) out.said.push(f); return say(f, c); };
    let shots = 0; const shoot = F.hooks.shoot; F.hooks.shoot = (...a) => { shots += 1; return shoot(...a); };
    try {
      if (eng.controlModes.getActiveModeId() !== 'on_foot') { eng.controlModes.setMode('on_foot'); }
      await wait(0.5);
      const live = [...eng.enemyManager.getEnemies()].filter((x) => x.state !== 'dead' && (!id || x.id === id));
      const ray = { hit: false, distance: 0, point: F.pos.clone(), normal: F.pos.clone() };
      const V = (x, y, z) => F.pos.clone().set(x, y, z);
      let spot = null, foe = null;
      for (const c of live) {
        for (let a = 0; a < 6.28 && !spot; a += 0.52) {
          const x = c.position.x + Math.sin(a) * 11, z = c.position.z + Math.cos(a) * 11;
          eng.collisionWorld.raycast(V(x, c.position.y + 4, z), V(0, -1, 0), 8, ray);
          if (!ray.hit || ray.normal.y < 0.9 || Math.abs(ray.point.y - c.position.y) > 1.5) continue;
          const at = ray.point.clone(), eye = V(x, at.y + 2.5, z), to = V(c.position.x, c.position.y + 1, c.position.z).sub(eye), d = to.length();
          eng.collisionWorld.raycast(eye, to.normalize(), d - 1, ray);
          if (!ray.hit) { spot = { at, yaw: Math.atan2(-(c.position.x - x), -(c.position.z - z)) + 1.5 }; foe = c; }
        }
        if (spot) break;
      }
      if (!spot) return { ...out, error: 'no place found', creatures: live.length };
      out.foe = [foe.id, foe.hp];
      F.known = true; F.captive = false; F.root.visible = true; F.state = 'waiting'; F.hp = F.maxHp();
      F.moveTo([spot.at.x, spot.at.y, spot.at.z], spot.yaw);
      const s = Math.sin(spot.yaw - 1.5), c = Math.cos(spot.yaw - 1.5);
      eng.onFootMode.placeAtSpawn({ position: [spot.at.x + s * 5, spot.at.y + 0.1, spot.at.z + c * 5], rotationY: 0 });
      eng.combatSystem.invulnerable = true;
      const yaw0 = F.yaw;
      for (let i = 0; i < 24 && foe.state !== 'dead'; i += 1) await wait(0.5);
      await wait(1.2);
      out.fight = { turned: +(F.yaw - yaw0).toFixed(2), shots, foeHp: foe.hp, dead: foe.state === 'dead', mode: eng.controlModes.getActiveModeId(), state: F.state, noFly: F.noFly, foe: !!F.foe, energy: F.energy, apart: +F.pos.distanceTo(foe.position).toFixed(1), rynnDead: eng.combatSystem.isDead() };
      // She strikes him.
      const p = eng.onFootMode.feetPos ?? eng._playerPos;
      out.struck = F.struckByRynn(p, V(F.pos.x - p.x, 0, F.pos.z - p.z).normalize(), 6, 0.5);
      // She walks away: 45 m if there is ground.
      let gone = null;
      for (let r = 45; r < 90 && !gone; r += 8) for (let a = 0; a < 6.28 && !gone; a += 0.35) {
        const x = F.pos.x + Math.sin(a) * r, z = F.pos.z + Math.cos(a) * r;
        eng.collisionWorld.raycast(V(x, F.pos.y + 20, z), V(0, -1, 0), 45, ray);
        if (ray.hit && ray.normal.y > 0.9) { const g = ray.point.clone(); if (F.landingPlace(g, 0)) gone = g; }
      }
      if (gone) {
        eng.onFootMode.placeAtSpawn({ position: [gone.x, gone.y + 0.1, gone.z], rotationY: 0 });
        const from = F.pos.distanceTo(gone); let took = 0;
        for (; took < 20; took += 0.5) { await wait(0.5); if (F.state === 'waiting' && F.pos.distanceTo(gone) < 12) break; }
        out.follow = { from: +from.toFixed(1), to: +F.pos.distanceTo(gone).toFixed(1), s: took, state: F.state };
      } else out.follow = 'no open ground';
      return out;
    } catch (err) { return { ...out, error: String(err && err.stack || err).slice(0, 300) }; }
    finally { F.say = say; F.hooks.shoot = shoot; }
  };
  // The bite: he stands with Rynn in the saddle before a creature, the left button held.
  window.__arokhBites = async (id) => {
    const eng = e(), F = eng.flightMode, out = {};
    const foe = [...eng.enemyManager.getEnemies()].find((x) => x.state !== 'dead' && (!id || x.id === id));
    if (!foe) return { error: 'no creature' };
    F.known = true; F.root.visible = true; F.state = 'waiting';
    const yaw = 0, to = foe.position;
    F.moveTo([to.x + Math.sin(yaw) * 3.4, to.y, to.z + Math.cos(yaw) * 3.4], yaw);
    if (eng.controlModes.getActiveModeId() !== 'flight') eng.controlModes.setMode('flight');
    F.state = 'ground'; F.sit?.(); F.aimYaw = yaw;
    let shots = 0; const shoot = F.hooks.shoot; F.hooks.shoot = (...a) => { shots += 1; return shoot(...a); };
    let bites = 0; const bite = F.hooks.bite; F.hooks.bite = (...a) => { bites += 1; return bite(...a); };
    const down = eng.input.isMouseDown.bind(eng.input); eng.input.isMouseDown = (b) => b === 0 || down(b);
    const hp = foe.hp, seen = []; 
    for (let i = 0; i < 16; i += 1) { await wait(0.25); F.headAt(F._a); seen.push([+(F.anim.overAt()).toFixed(2), +F._a.distanceTo(foe.position).toFixed(1), F.state, Math.round(F.hp)]); }
    eng.input.isMouseDown = down; F.hooks.shoot = shoot; F.hooks.bite = bite;
    return { foe: foe.id, hp: [hp, foe.hp], shots, bites, seen };
  };
})();
