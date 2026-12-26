// Does she hang in the air or shiver between standing and falling while she walks on against something? From places all over the level she runs in 8 directions (26 Dec 2026).
//   await __hover({ places: 25, secs: 2.5, compare: true }) -> per rule { runs, hang: runs with half a second in the air without falling, shiver: runs with more than 6 changes between ground and air or up and down, way: mean distance, worst: [...] }        needs moves.js
window.__hover = async ({ places = 25, secs = 2.5, compare = false, budget = 22000 } = {}) => {
  const e = window.__engine, P = e.onFootMode, W = e.collisionWorld, V = e._playerPos.constructor, R = __mv(), out = {}; e.fixedUpdate = () => {};
  if (e.controlModes.getActiveModeId() !== 'on_foot') e.controlModes.setMode('on_foot');
  const all = [...e.levelLogic.entities.values()].map((x) => x.root.position).concat(e.enemyManager.enemies.map((x) => x.position)), at = [];
  for (let i = 0; i < places * 3 && at.length < places; i++) { const p = all[Math.floor(((i * 0.618034) % 1) * all.length)]; const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(new V(p.x + 1.2, p.y + 1.5, p.z), new V(0, -1, 0), 6, h); if (h.hit && h.normal.y > 0.8 && !W.footing(h.point.x, h.point.y, h.point.z, 0.3, 0.6)?.steep) at.push(h.point.clone()); }
  const ends = {};
  for (const rule of compare ? [false, true] : [true]) {
    W.steepAside = W.restOnSlope = rule; const r = out[rule ? 'now' : 'before'] = { runs: 0, hang: 0, shiver: 0, way: 0, worst: [] }, t0 = performance.now(); let k = -1;
    for (const p of at) { if (performance.now() - t0 > budget / (compare ? 2 : 1)) break; for (let d = 0; d < 8; d += 2) { k++; const yaw = d * Math.PI / 4 + (k % 2) * 0.39; R.put(p, yaw); P.velocity.set(0, 0, 0); R.step(0.05); P.cameraYaw = P.facingYaw = yaw; R.down('KeyW');
      let hang = 0, most = 0, flips = 0, was = P.grounded, y = P.feetPos.y, up = 0; R.step(secs, () => { const g = P.grounded || P.isSwimming() || !!P.climb; if (g !== was) flips++; was = g; hang = !g && !P.jumped && Math.abs(P.feetPos.y - y) < 0.03 ? hang + 1 : 0; most = Math.max(most, hang); const dy = P.feetPos.y - y; if (Math.abs(dy) > 0.01) { if (dy * up < 0) flips++; up = dy; } y = P.feetPos.y; }); R.up();
      const way = Math.hypot(P.feetPos.x - p.x, P.feetPos.z - p.z); r.runs++; r.way += way; if (most > 30) r.hang++; if (flips > 6) r.shiver++; if ((most > 30 || flips > 6) && r.worst.length < 5) r.worst.push([p.toArray().map((v) => +v.toFixed(1)).join(), +yaw.toFixed(2), most, flips]);
      if (compare) { if (rule) { const b = ends[k]; if (b !== undefined && b - way > 1.5) (r.shorter ??= []).push([p.toArray().map((v) => +v.toFixed(1)).join(), +yaw.toFixed(2), +b.toFixed(1), +way.toFixed(1)]); if (b !== undefined && way - b > 1.5) r.further = (r.further ?? 0) + 1; } else ends[k] = way; } }
      await new Promise((q) => setTimeout(q, 0)); }
    r.way = +(r.way / Math.max(1, r.runs)).toFixed(2);
  }
  W.steepAside = W.restOnSlope = true; R.end(); return { level: e.activeLevelId, ...out };
};
