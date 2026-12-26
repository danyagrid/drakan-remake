// Can she be pressed out of a room? From a grid of standing places she runs (jumps, crouches, rolls) at the walls in 12 directions; told when she ends
// where no floor lies under her, or goes through one. Needs moves.js.
//   await __roomPush([[x,y,z], ...a place in each room], { step: 2, dirs: 12, secs: 2.2, show: [node ids], hide: [...] })
//   -> { tried, out: [[start, yaw, how, left the floor at, now]] }
window.__roomPush = async (rooms, o = {}) => {
  const e = window.__engine, W = e.collisionWorld, R = __mv(), P = R.P, V = P.feetPos.constructor, hit = { hit: false, distance: 0, point: new V(), normal: new V() }, down = new V(0, -1, 0), up = new V(0, 1, 0), sl = () => new Promise((r) => setTimeout(r, 0)), out = [], f2 = (v) => v.toArray().map((q) => +q.toFixed(2));
  const ls = Object.values(e).find((v) => v && v.hiddenIds && v.setVisible); for (const [ids, on] of [[o.show, true], [o.hide, false]]) for (const n of ids ?? []) for (const i of ls.nodes.get(n).links) { const id = ls.nodes.get(i)?.entity; if (id) ls.setVisible(id, on); }
  // from every seed as far as she could walk on a grid, inside the room only (cells where floor and ceiling touch are rock)
  const places = [], used = new Set(), st = o.step ?? 2, stand = (x, y, z) => { W.raycast(new V(x, y + 0.6, z), down, 1.8, hit); if (!hit.hit || hit.normal.y < 0.6) return null; const f = hit.point.y; W.raycast(new V(x, f + 0.1, z), up, 1.6, hit); return hit.hit ? null : f; };
  for (const r of rooms) { const y0 = stand(...r); if (y0 === null) { out.push(['no room at', r]); continue; } const todo = [[r[0], y0, r[2]]], n0 = places.length; while (todo.length && places.length - n0 < (o.most ?? 60)) { const c = todo.shift(), key = c.map((q) => Math.round(q / st)).join(); if (used.has(key)) continue; used.add(key); places.push(c);
    for (const [dx, dz] of [[st, 0], [-st, 0], [0, st], [0, -st]]) { const y = stand(c[0] + dx, c[1], c[2] + dz); if (y === null) continue; const a = new V(c[0], c[1] + 0.9, c[2]), b = new V(c[0] + dx, y + 0.9, c[2] + dz), l = a.distanceTo(b); W.raycast(a, b.clone().sub(a).normalize(), l + 0.3, hit); if (!hit.hit) todo.push([b.x, y, b.z]); } } }
  e.fixedUpdate = () => {}; const real = e.render; e.render = () => {}; e.setPaused(true); let tried = 0, k = 0;
  try {
    for (const at of places) {
      const p = new V(...at); W.raycast(p.clone().setY(p.y + 0.4), down, 1.2, hit); if (!hit.hit || hit.normal.y < 0.7) continue; p.y = hit.point.y; W.raycast(p.clone().setY(p.y + 0.1), up, 1.75, hit); if (hit.hit) continue; // she could not stand there
      for (let d = 0; d < (o.dirs ?? 12); d++) for (const how of o.how ?? ['run', 'jump', 'low']) {
        const yaw = d * Math.PI * 2 / (o.dirs ?? 12); P.placeAtSpawn({ position: [p.x, p.y + 0.02, p.z], rotationY: yaw }); P.cameraYaw = P.facingYaw = yaw; R.up(); R.step(.1); tried++; let floor = P.feetPos.clone(), lost = 0, bad = null;
        const each = () => { const f = P.feetPos; W.raycast(new V(f.x, f.y + 0.3, f.z), down, 60, hit); if (hit.hit) { lost = 0; if (P.grounded) floor = f.clone(); } else if (++lost > 20 && !bad) bad = [f2(floor), f2(f)]; if (!bad && floor.y - f.y > (o.deep ?? 2.6)) { W.raycast(new V(floor.x, floor.y + 0.1, floor.z), down, 0.5, hit); if (hit.hit) bad = [f2(floor), f2(f), 'fell']; } };
        R.down('KeyW'); if (how === 'low') R.down('ControlLeft'); for (let i = 0; i < (o.secs ?? 2.2) / .55 && !bad; i++) { R.step(.45, each); if (how !== 'run') R.down('Space'); R.step(.1, each); R.up('Space'); } R.up('KeyW', 'ControlLeft'); if (!bad) R.step(.15, each);
        if (bad) out.push([f2(p), +yaw.toFixed(2), how, ...bad]); if (++k % 20 === 0) await sl();
      }
    }
  } finally { R.end(); delete e.render; if (e.render !== real) e.render = real; e.setPaused(false); }
  return { places: places.length, tried, out };
};
