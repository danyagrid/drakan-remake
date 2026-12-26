// A real fight in the air: Rynn on Arokh against the level's nearest dragon, flown by a simple pilot who keeps his distance, slides sideways and shoots.
// __dragonDuel({n, secs, dodge}) → per fight: who died, how long, Arokh's health, hits on both sides.
(() => {
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  window.__dragonDuel = async ({ n = 3, secs = 60, dodge = true } = {}) => {
    const e = window.__engine, F = e.flightMode, D = e.enemyDragons, out = [];
    const keys = new Set(), mouse = new Set(), I = e.input;
    const kd = I.isKeyDown.bind(I), md = I.isMouseDown.bind(I);
    I.isKeyDown = (k) => keys.has(k) || kd(k); I.isMouseDown = (b) => mouse.has(b) || md(b);
    try {
      for (let k = 0; k < n; k += 1) {
        const f = D.flyers.filter((x) => !x.dead && x.root.visible)[k];
        if (!f) break;
        F.known = true; if (F.root) F.root.visible = true; F.hp = F.maxHp(); F.fallen = false; F.energy = 100;
        const c = f.root.position, ray = { hit: false, distance: 0, point: c.clone(), normal: c.clone() };
        // A free place 40 m from it.
        let best = null;
        for (let a = 0; a < 6.28; a += 0.3) for (const h of [0, 8, 16]) for (const r of [40, 28]) {
          const p = c.clone().add(c.clone().set(Math.sin(a) * r, h, Math.cos(a) * r)), d = p.clone().sub(c), l = d.length();
          e.collisionWorld.raycast(c, d.normalize(), l + 6, ray); if (ray.hit) continue;
          e.collisionWorld.raycast(p, d.clone().set(0, -1, 0), 200, ray); if (!ray.hit || ray.distance < 6) continue;
          if (F.inLevel && !F.inLevel(p)) continue;
          best = p; break;
        }
        if (!best) { out.push({ id: f.id, skipped: 'no free place' }); continue; }
        const yaw = Math.atan2(-(c.x - best.x), -(c.z - best.z));
        if (e.controlModes.getActiveModeId() !== 'flight') { F.state = 'waiting'; F.moveTo([best.x, best.y, best.z], yaw); e.controlModes.setMode('flight'); }
        F.state = 'air'; F.sit?.(); F.pos.copy(best); F.prev.copy(best); F.yaw = F.prevYaw = F.aimYaw = yaw; F.aimPitch = 0; F.throttle = F.strafe = F.climb = 0;
        let hits = 0, hurt = 0, shots = 0; const hp0 = f.hp;
        const dm = F.damage.bind(F); F.damage = (a) => { hits += 1; hurt += a; return dm(a); };
        const sh = F.hooks.shoot; F.hooks.shoot = (...a) => { shots += 1; return sh(...a); };
        const t0 = performance.now(); let side = 1, turnAt = 0, last = [];
        while ((performance.now() - t0) / 1000 < secs && !f.dead && F.hp > 0 && F.state !== 'falling' && F.active) {
          const t = (performance.now() - t0) / 1000, to = f.root.position.clone().sub(F.pos), d = to.length();
          F.aimYaw = Math.atan2(-to.x, -to.z); F.aimPitch = Math.max(-1, Math.min(1, -Math.atan2(to.y, Math.hypot(to.x, to.z)))); 
          keys.clear();
          if (d > 45) keys.add('KeyW'); else if (d < 22) keys.add('KeyS');
          if (dodge) { if (t > turnAt) { side = Math.random() < 0.5 ? 1 : -1; turnAt = t + 0.8 + Math.random(); } keys.add(side > 0 ? 'KeyD' : 'KeyA'); }
          mouse.add(0); await wait(0.05);
          if (last.length < 12 && t > last.length * 2) last.push([+d.toFixed(0), Math.round(F.hp), Math.round(f.hp)]);
        }
        keys.clear(); mouse.clear(); F.damage = dm; F.hooks.shoot = sh;
        out.push({ id: f.id, secs: +((performance.now() - t0) / 1000).toFixed(1), enemyHp: [hp0, Math.max(0, f.hp)], arokh: Math.round(F.hp), hits, hurt, shots, state: F.state, last });
        if (F.hp <= 0 || !F.active) break;
        await wait(1);
      }
    } finally { I.isKeyDown = kd; I.isMouseDown = md; }
    return { level: e.activeLevelId, dodge, out };
  };
})();
