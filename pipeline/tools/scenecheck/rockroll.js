// Rolling rocks against the original's rule (0x10020120): on level ground the speed falls by 6 x Friction of itself a second (not by a fixed amount), on a
// slope it settles at pull / rate. Every free rock of the level is set rolling at 2 and at 6 m/s where it stands on flat ground.
window.__rockroll = () => {
  const L = window.__engine.levelLogic, V = window.__engine.onFootMode.feetPos.constructor, far = new V(0, -400, 0), out = [], G = 6000 / 512;
  const all = L.boulders.filter((b) => b.health > 0 && !b.held), keep = all.map((b) => [b, b.center.clone(), b.health, b.waiting]), state = JSON.stringify(L.getState());
  const real = L.collisionWorld.raycast; let n = { x: 0, y: 1, z: 0 }, bad = 0;
  // a made-up plane instead of the level: exact ground, no walls
  const plane = (tilt) => { n = { x: Math.sin(tilt), y: Math.cos(tilt), z: 0 }; L.collisionWorld.raycast = (o, d, max, hit) => { const dn = d.x * n.x + d.y * n.y + d.z * n.z, h = (o.x - ox) * n.x + (o.y - oy) * n.y + (o.z - oz) * n.z, t = -h / dn; hit.hit = dn < 0 && t >= 0 && t <= max && Math.abs(d.y) > 0.5; hit.distance = t; if (hit.hit) { hit.point.copy(o).addScaledVector(d, t); hit.normal.set(n.x, n.y, n.z); } return hit; }; };
  let ox = 0, oy = 0, oz = 0;
  const seen = new Set();
  try {
    for (const b of all) {
      const key = b.friction + '/' + b.radius.toFixed(1); if (seen.has(key)) continue; seen.add(key);
      for (const [tilt, v0] of [[0, 2], [0, 6], [0.2, 0], [0.5, 0]]) {
        L.wakeBoulder(b); b.waiting = false; b.health = 1e9; b.resting = false; b.still = 0; b.center.set(500, 500, 500); ox = 500; oy = 500 - b.radius; oz = 500; plane(tilt); b.vel.set(v0, 0, 0); L.placeBoulder(b);
        let want = v0; const ny = Math.cos(tilt), pull = G * ny * Math.sin(tilt), rate = Math.min(3.8, 6 * b.friction * ny * ny); let worst = 0;
        for (let i = 0; i < 180 && !b.resting; i++) { L.updateBoulders(1 / 60, far, null); want += pull / 60; const slow = pull > 400 / 512 ? Math.min(rate * want, 0.8 * pull) : rate * want; want = Math.max(0, want - slow / 60); worst = Math.max(worst, Math.abs(Math.hypot(b.vel.x, b.vel.z) - want)); }
        const ok = worst < 0.25; bad += ok ? 0 : 1; out.push(`${ok ? 'ok  ' : 'FAIL'} ${b.node?.class} friction ${b.friction} slope ${Math.round(tilt * 57.3)} from ${v0} m/s: after 3 s ${Math.hypot(b.vel.x, b.vel.z).toFixed(2)} m/s, original ${want.toFixed(2)}, off by at most ${worst.toFixed(2)}`);
      }
    }
  } finally { L.collisionWorld.raycast = real; for (const [b, c, h, w] of keep) { b.center.copy(c); b.health = h; b.waiting = w; b.resting = true; b.vel.set(0, 0, 0); L.placeBoulder(b); } L.applyState(JSON.parse(state)); }
  return `${bad ? 'FAIL' : 'ok'}: ${all.length} rocks, ${seen.size} kinds, ${bad} wrong\n` + out.join('\n');
};
// The rock meant for an orc (Ruined Village 1341, "boulder_for_orc"): let go as its trigger does it; how far it rolls and how near it comes to whom.
window.__orcRock = () => {
  const e = window.__engine, L = e.levelLogic, b = L.boulders.find((x) => x.node?.class === 'boulder_for_orc'), far = new e.onFootMode.feetPos.constructor(0, -400, 0), near = {};
  const all = [...e.enemyManager.enemiesById.values()], from = b.center.clone(), p = from.clone(); let way = 0, s = 0;
  b.waiting = false; L.wakeBoulder(b);
  for (; s < 1800 && !b.resting; s++) {
    L.updateBoulders(1 / 60, far, null); way += b.center.distanceTo(p); p.copy(b.center);
    for (const n of all) { const d = n.position.distanceTo(b.center) - b.radius; if (!near[n.id] || d < near[n.id].d) near[n.id] = { d, at: s / 60, v: b.vel.length(), state: n.state, hp: n.hp }; }
  }
  return `rolls ${way.toFixed(1)} m in ${(s / 60).toFixed(1)} s, ${from.distanceTo(b.center).toFixed(1)} m away, at rest: ${b.resting}\n` + Object.entries(near).sort((x, y) => x[1].d - y[1].d).slice(0, 4).map(([id, n]) => `  ${id}: ${n.d.toFixed(2)} m after ${n.at.toFixed(1)} s at ${n.v.toFixed(1)} m/s, ${n.state}, health ${Math.round(n.hp)}`).join('\n');
};
