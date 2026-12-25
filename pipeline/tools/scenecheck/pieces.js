// Breaks props one after another and follows their pieces: await __pieces({ max: 12 }) ->
// [[prop, pieces, at rest, slowest s, highest gap under a resting piece, deepest sunk, how flat (1 = lying on its broad side), fell away]]
window.__pieces = async (o = {}) => {
  const e = window.__engine, s = e.interactableSystem, fx = o.fx ?? e.effects, V = e._playerPos.constructor, out = [];
  e.setPaused(true);
  try {
    for (const d of s.destructibles.filter((x) => (o.only?.test(x.id) ?? true) && x.alive && x.burst && !x.scriptOnly).slice(0, o.max ?? 12)) {
      const before = new Set(fx.solids); s.damageDestructible(d.id, 9999);
      const mine = new Set(); let slow = 0;
      const seen = new Map();
      for (let i = 0; i < 60 * 5; i++) {
        fx.fixedUpdate(1 / 60, null, d.position); for (const p of fx.solids) if (!before.has(p) && p.body) mine.add(p);
        for (const p of mine) if (p.body.resting && !seen.has(p)) { seen.set(p, i / 60); slow = Math.max(slow, i / 60); }
      }
      let gap = 0, sunk = 0, flat = 0, away = 0;
      for (const p of mine) {
        const b = p.body, hit = { hit: false, distance: 0, point: new V(), normal: new V() }; const c = b.middle.clone().applyQuaternion(p.root.quaternion).add(p.root.position);
        e.collisionWorld.raycast(new V(c.x, c.y + 0.3, c.z), new V(0, -1, 0), 30, hit); if (!hit.hit || c.y - hit.point.y > 3) { away++; continue; }
        let low = 1e9; for (let k = 0; k < 8; k++) low = Math.min(low, new V(k & 1 ? b.half.x : -b.half.x, k & 2 ? b.half.y : -b.half.y, k & 4 ? b.half.z : -b.half.z).applyQuaternion(p.root.quaternion).add(c).sub(hit.point).dot(hit.normal));
        gap = Math.max(gap, low); sunk = Math.min(sunk, low);
        const h = [b.half.x, b.half.y, b.half.z], ax = h.indexOf(Math.min(...h)), a = new V(+(ax === 0), +(ax === 1), +(ax === 2)).applyQuaternion(p.root.quaternion); flat += Math.abs(a.dot(hit.normal)) > 0.9 ? 1 : 0;
      }
      out.push([d.id, mine.size, seen.size, +slow.toFixed(1), +gap.toFixed(2), +sunk.toFixed(2), +(flat / Math.max(1, mine.size)).toFixed(2), away]);
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally { e.setPaused(false); }
  return out;
};
