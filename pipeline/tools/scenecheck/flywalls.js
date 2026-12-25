// Do flying enemies go through walls? Flies them on a private clock while the target moves to them from the level's start.
//   await __flyWalls({ secs: 25 }) -> { id: { crossed, deep: [metres into rock, seconds], from, to } }
window.__flyWalls = async (o = {}) => {
  const e = window.__engine, D = e.enemyDragons ?? Object.values(e).find((x) => x?.flyers), W = e.collisionWorld, V = e._playerPos.constructor;
  const hit = { hit: false, distance: 0, point: new V(), normal: new V() }, d = new V(), out = {}, start = new V(...(o.start ?? e._playerPos.toArray()));
  const ray = (a, b) => { d.subVectors(b, a); const n = d.length(); if (n < 1e-5) return false; hit.hit = false; W.raycast(a, d.divideScalar(n), n, hit); return hit.hit; };
  const dirs = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) dirs.push(new V(x, y, z).normalize());
  e.setPaused(true); const was = D.flyers.map((f) => [f.root.position.clone(), f.velocity.clone(), f.root.visible, f.dormant]);
  const kill = [];
  try {
    for (const f of D.flyers) { if (o.wake) { f.dormant = false; f.root.visible = true; } }
    for (const goal of D.flyers.filter((f) => f.root.visible && !f.dead)) {
      D.flyers.forEach((f, i) => { f.root.position.copy(was[i][0]); f.velocity.set(0, 0, 0); });
      const t = start.clone(), last = D.flyers.map((f) => f.root.position.clone()), end = goal.home.clone(), n = (o.secs ?? 20) * 60;
      for (let i = 0; i < n; i++) {
        t.lerpVectors(start, end, Math.min(1, i / (n * 0.7)) * 0.85); D.fixedUpdate(1 / 60, t, true, () => {});
        D.flyers.forEach((f, k) => { if (!f.root.visible || f.dead) return; const p = f.root.position, r = out[f.id] ??= { crossed: 0, deep: 0, secs: 0, r: +f.radius.toFixed(1), at: null, moved: 0 };
          r.moved = Math.max(r.moved, +p.distanceTo(was[k][0]).toFixed(1));
          if (ray(last[k], p)) { r.crossed++; r.at ??= p.toArray().map((x) => +x.toFixed(1)); } last[k].copy(p);
          if (i % 6 === 0) { let m = f.radius; for (const q of dirs) { hit.hit = false; W.raycast(p, q, f.radius, hit); if (hit.hit) m = Math.min(m, hit.distance); } const deep = f.radius - m; if (deep > 0.3) r.secs = +(r.secs + 0.1).toFixed(1); r.deep = Math.max(r.deep, +deep.toFixed(2)); } });
        if (i % 120 === 0) await new Promise((r) => setTimeout(r, 0));
      }
    }
  } finally { D.flyers.forEach((f, i) => { f.root.position.copy(was[i][0]); f.velocity.copy(was[i][1]); f.root.visible = was[i][2]; f.dormant = was[i][3]; }); e.setPaused(false); }
  return out;
};
