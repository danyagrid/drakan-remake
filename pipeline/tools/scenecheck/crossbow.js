// Breaks a level's crossbows and follows every piece: does it fall, tumble, come to rest on the ground, without hovering, sinking or rolling off?
// __crossbow(n) -> per crossbow { id, pieces: [{ cls, body, far, up, gap, moved, still }] }. gap: metres between its lowest corner and the ground at the end.
window.__crossbow = async (n = 3) => {
  const e = window.__engine, T = e.turrets, F = e.effects, W = e.collisionWorld, V = e._playerPos.constructor, out = [];
  const all = T.turrets.filter((t) => !t.dead).slice(0, n);
  for (const t of all) {
    const at = t.root.position.clone(), before = new Set(F.solids);
    e._playerPos && e.onFootMode?.setPosition?.(at.clone().add(new V(6, 0, 6)));
    T.hurt(t.id, 1e6);
    const log = [];
    for (let i = 0; i < 60 * 9; i++) {
      F.fixedUpdate(1 / 60, null, at);
      for (const s of F.solids) if (!before.has(s) && !log.some((l) => l.s === s)) log.push({ s, cls: s.cls, body: !!s.body, turn0: s.root.quaternion.clone(), top: 0, at: null });
      for (const l of log) { l.top = Math.max(l.top, l.s.root.position.y - at.y); if (i === 60 * 7) l.at = l.s.root.position.clone(); }
      if (i % 60 === 59) await null;
    }
    out.push({ id: t.id, at: at.toArray().map(Math.round), pieces: log.map((l) => {
      const b = W.THREE ? null : l.s.root; b.updateMatrixWorld(true); let low = Infinity; const v = new V();
      b.traverse((o) => { const p = o.isMesh && o.geometry.attributes.position; if (p) for (let i = 0; i < p.count; i++) low = Math.min(low, v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).y); });
      const hit = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(b.position.clone().setY(b.position.y + 0.6), new V(0, -1, 0), 30, hit);
      return { cls: l.cls, body: l.body, far: +Math.hypot(b.position.x - at.x, b.position.z - at.z).toFixed(1), up: +l.top.toFixed(1), gap: hit.hit && low < 1e9 ? +(low - hit.point.y).toFixed(2) : null,
        turned: +(2 * Math.acos(Math.min(1, Math.abs(l.turn0.dot(b.quaternion)))) * 57.3).toFixed(0), moved: l.at ? +l.at.distanceTo(b.position).toFixed(2) : null, rest: l.s.body?.resting ?? null };
    }) });
  }
  return out;
};
