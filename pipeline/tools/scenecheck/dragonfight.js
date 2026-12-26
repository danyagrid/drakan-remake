// A fight with every enemy dragon of a level, on its own clock: a target circles near it (or stands), and what the dragon does is written down.
// await __dragonFight({ n: 6, secs: 30, move: true, kill: true }) -> [{ id, species, noticed, minds: {mind: seconds}, shots, hits, near, far, speed, jerk, stuck, death }]
window.__dragonFight = async (o = {}) => {
  const e = window.__engine, D = e.enemyDragons, out = [], keep = e.fixedUpdate, dt = 1 / 60; e.fixedUpdate = () => {};
  const V = e.onFootMode.feetPos.constructor, H = D.hooks, shoot = H.shoot, hurt = H.hurt, dist = H.distance; const T = new V();
  try {
    for (const f of D.flyers.filter((x) => !x.dead && (!o.species || x.id.includes(o.species))).slice(0, o.n ?? 6)) {
      f.dormant = false; f.root.visible = true; const r = { id: f.id, noticed: null, minds: {}, clips: {}, shots: 0, aim: 0, hits: 0, stings: 0, near: 1e9, far: 0, speed: 0, turn: 0, jerk: 0, low: 1e9, death: null };
      const at0 = f.root.position.clone(), yaw = f.root.rotation.y, a0 = Math.atan2(-Math.cos(yaw), -Math.sin(yaw)); let shotAt = -9, gaps = [], t = 0, last = f.root.position.clone(), lastV = new V(), lastYaw = yaw, still = 0;
      H.shoot = (cls, from, dir) => { r.shots++; r.cls = cls; const to = T.clone().sub(from).normalize(); r.aim = Math.max(r.aim, Math.acos(Math.min(1, to.dot(dir))) * 57.3); gaps.push(t - shotAt); shotAt = t; }; H.hurt = (n) => { r.stings += n; }; H.distance = (p) => p.distanceTo(T) - 0.5;
      const R = o.radius ?? 18;
      for (; t < (o.secs ?? 30); t += dt) {
        const a = a0 + (o.move === false ? 0 : t * 0.5); T.set(at0.x + Math.cos(a) * R, at0.y + (o.move === false ? 0 : Math.sin(t * 0.7) * 3), at0.z + Math.sin(a) * R);
        const others = D.flyers.filter((x) => x !== f && x.root.visible); others.forEach((x) => { x.root.visible = false; }); D.fixedUpdate(dt, T, true, () => { r.shots++; }); others.forEach((x) => { x.root.visible = true; });
        const p = f.root.position; if (r.noticed === null && f.hunting) r.noticed = +t.toFixed(1); r.minds[f.mind] = (r.minds[f.mind] ?? 0) + dt; const c = (typeof f.anim.current === 'string' ? f.anim.current : f.anim.current?.getClip?.().name) ?? '?'; r.clips[c] = (r.clips[c] ?? 0) + dt;
        const d = p.distanceTo(T); r.near = Math.min(r.near, d); r.far = Math.max(r.far, d); const v = p.clone().sub(last).divideScalar(dt); r.speed = Math.max(r.speed, v.length()); if (t > 0.1 && !['sting', 'back'].includes(f.mind)) r.jerk = Math.max(r.jerk, v.distanceTo(lastV)); lastV.copy(v);
        const dy = Math.atan2(Math.sin(f.root.rotation.y - lastYaw), Math.cos(f.root.rotation.y - lastYaw)); r.turn = Math.max(r.turn, Math.abs(dy) / dt); lastYaw = f.root.rotation.y; if (f.hunting && v.length() < 0.2) still += dt; last.copy(p);
      }
      r.still = +still.toFixed(1); gaps.shift(); gaps.sort((a, b) => a - b); r.gap = gaps.length ? +gaps[gaps.length >> 1].toFixed(2) : null;
      if (o.kill !== false) { D.hurt(f, 1e6, 'player'); let s = 0; for (; s < 14 && f.mind !== 'lie'; s += dt) D.fixedUpdate(dt, T, true, () => {}); let low = 1e9; f.root.updateMatrixWorld(true); f.root.traverse((b) => { if (b.isBone) low = Math.min(low, b.matrixWorld.elements[13]); }); r.death = { s: +s.toFixed(1), mind: f.mind, seen: f.root.visible, gap: +(low - f.goal.y).toFixed(2), fell: +(last.y - f.goal.y).toFixed(1) }; }
      for (const k of ['near', 'far', 'speed', 'turn', 'jerk', 'aim']) r[k] = +r[k].toFixed(1); for (const m of [r.minds, r.clips]) for (const k in m) m[k] = +m[k].toFixed(1); out.push(r);
    }
    return out;
  } finally { H.shoot = shoot; H.hurt = hurt; H.distance = dist; e.fixedUpdate = keep; }
};
