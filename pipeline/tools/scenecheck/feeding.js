// Scavengers eat bodies (original 0x1010c8d0): lays a dead creature `far` m from one, nobody in sight, and tells what it does second by second; then she comes: does it stop?
//   await __feeding({ far: 8, secs: 25 }) -> { id, log: [[s, does, distance, clip]], fed, seen }
window.__feeding = async (o = {}) => {
  const e = window.__engine, m = e.enemyManager, V = e._playerPos.constructor, A = e.animationSystem, real = e.fixedUpdate, all = m.enemies.slice(), cull = m.cullDistSq, sleep = m.sleepDistSq, out = [];
  const eaters = all.filter((x) => x.kind?.rfl === 0x29 && x.state !== 'dead'), other = all.find((x) => x.kind?.rfl === 0x31 && x.state !== 'dead'); e.fixedUpdate = () => {}; m.cullDistSq = m.sleepDistSq = 1e12;
  try {
    for (const x of eaters.slice(0, o.n ?? 4)) {
      const keep = [other.state, other.position.clone(), other.root.visible], away = x.position.clone().add(new V(0, 400, 0)); x.root.visible = true; x.root.position.copy(x.position); other.state = 'dead'; other.root.visible = true;
      other.position.copy(x.position).add(new V(o.far ?? 8, 0, 0)); m.enemies.length = 0; m.enemies.push(x, other); const log = []; let fed = 0, last = '';
      for (let i = 0; i < (o.secs ?? 25) * 60; i++) { m.fixedUpdate(1 / 60, away, true, () => {}); A.update(1 / 60); const does = x.meal?.does ?? x.state; if (does !== last) { if (does === 'feed') fed++; log.push([+(i / 60).toFixed(1), does, +x.position.distanceTo(other.position).toFixed(1), A.actors.get(x.id)?.activeMixerAction?.getClip().name ?? A.actors.get(x.id)?.state ?? '']); last = does; } if (i % 300 === 299) await new Promise((r) => setTimeout(r, 0)); }
      const d = o.near ?? 4, by = x.position.clone().add(new V(Math.sin(x.facingYaw) * -d, 0, Math.cos(x.facingYaw) * -d)); const g = e.collisionWorld.footing(by.x, by.y, by.z, 3, 8); if (g) by.y = g.y; const trace = [+(by.y - x.position.y).toFixed(2), m.hasLineOfSight(x, by), +Math.sqrt(x.aggroRadiusSq).toFixed(1), m.notices(x, x.position.distanceToSquared(by), by), x.ignoringPlayer, x.state, x.meal?.does ?? null, +x.losCheckTimer.toFixed(2)]; let seen = null; for (let i = 0; i < 180 && seen === null; i++) { m.fixedUpdate(1 / 60, by, true, () => {}); A.update(1 / 60); if (x.state !== 'idle') seen = +(i / 60).toFixed(2); }
      out.push({ id: x.id, log, fed, seen, left: x.meal?.does ?? null, trace }); other.state = keep[0]; other.position.copy(keep[1]); other.root.visible = keep[2];
    }
  } finally { m.enemies.length = 0; m.enemies.push(...all); m.cullDistSq = cull; m.sleepDistSq = sleep; e.fixedUpdate = real; }
  return out;
};
