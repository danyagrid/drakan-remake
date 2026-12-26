// Can she pass through living creatures (walking, running, rolling, jumping)? Does her side jump clear a fence? Needs moves.js.
// __through(n) -> [{ who, how, start, nearest, passed }];  __fence(ids) -> [{ id, side, move, up, across, end, clips, drop }]
window.__through = async (n = 4) => {
  const e = window.__engine, R = __mv(), P = R.P, V = P.feetPos.constructor, out = []; e.fixedUpdate = () => {}; const W = e.collisionWorld;
  const ray = (p, d, far) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(p, d, far, h); return h.hit ? h : null; };
  try {
    let done = 0;
    for (const x of e.enemyManager.getEnemies()) {
      if (done >= n || x.state === 'dead') continue; const c = x.position.clone(); let dir = null;
      for (let k = 0; k < 8 && !dir; k++) { const d = new V(-Math.sin(k * Math.PI / 4), 0, -Math.cos(k * Math.PI / 4)), s = c.clone().addScaledVector(d, -3.5), g = ray(s.clone().setY(c.y + 1), new V(0, -1, 0), 2), g2 = ray(c.clone().addScaledVector(d, 3).setY(c.y + 1), new V(0, -1, 0), 2); if (g && g2 && Math.abs(g.point.y - c.y) < 0.4 && Math.abs(g2.point.y - c.y) < 0.4 && !ray(s.clone().setY(c.y + 0.9), d, 6.5)) dir = [d, k * Math.PI / 4]; }
      if (!dir) continue; done++; x.root.visible = true; // (the creatures' own step shows them when she is near; it does not run here)
      for (const [how, keys, tap] of [['run', ['KeyW'], null], ['roll', ['KeyW'], 'AltLeft'], ['jump', ['KeyW'], 'Space']]) {
        R.put(c.clone().addScaledVector(dir[0], -3.5), dir[1]); const m = { who: x.id ?? x.type, how, nearest: 9, passed: false, tele: 0 }; let last = P.feetPos.clone(); R.down(...keys); let tapped = !tap;
        R.step(1.8, () => { const d = Math.hypot(P.feetPos.x - c.x, P.feetPos.z - c.z), along = P.feetPos.clone().sub(c).dot(dir[0]); if (!tapped && d < 2.4) { R.down(tap); tapped = true; } m.nearest = Math.min(m.nearest, d); if (along > 0.8 && Math.abs(P.feetPos.y - c.y) < 1) m.passed = true; m.tele = Math.max(m.tele, P.feetPos.distanceTo(last)); last.copy(P.feetPos); }); R.up();
        m.nearest = +m.nearest.toFixed(2); m.tele = +m.tele.toFixed(2); m.clips = R.clips.slice(0, 4).join('>'); out.push(m);
      }
    }
    return out;
  } finally { R.end(); }
};
window.__fence = async (ids) => {
  const e = window.__engine, R = __mv(), P = R.P, V = P.feetPos.constructor, out = []; e.fixedUpdate = () => {};
  try {
    for (const s of e.worldManager.activeLevel.entities.filter((x) => ids ? ids.includes(x.id) : /fence/.test(x.model ?? ''))) {
      const p = new V(...s.position), root = e.levelLogic.entities?.get?.(s.id)?.root ?? null; const q = root ? root.quaternion : null; const n = new V(0, 0, 1); if (q) n.applyQuaternion(q); else n.set(Math.sin(s.rotation?.[1] ?? 0), 0, Math.cos(s.rotation?.[1] ?? 0));
      const box = root ? P._ladderProbe && null : null;
      for (const side of [1, -1]) for (const [move, off] of [['KeyD', Math.PI / 2], ['KeyA', -Math.PI / 2], ['KeyW', 0]]) for (const back of [0.6, 1.3]) {
        const go = n.clone().multiplyScalar(-side), yaw = Math.atan2(-go.x, -go.z) + off; // she looks along the fence; her side is towards it
        R.put(p.clone().addScaledVector(n, side * back), yaw); const a = P.feetPos.clone(); let up = 0, drop = 0, ly = a.y; R.down(move, 'Space'); R.step(0.08); R.up('Space');
        R.step(1.4, () => { up = Math.max(up, P.feetPos.y - a.y); drop = Math.max(drop, ly - P.feetPos.y); ly = P.feetPos.y; }); R.up(); R.step(0.5);
        const d = P.feetPos.clone().sub(a); out.push({ id: s.id, side, move, back, up: +up.toFixed(2), across: +d.dot(go).toFixed(2), along: +Math.hypot(d.x - go.x * d.dot(go), d.z - go.z * d.dot(go)).toFixed(2), y: +d.y.toFixed(2), grounded: P.grounded, clips: R.clips.slice(0, 4).join('>') });
      }
    }
    return out;
  } finally { R.end(); }
};
