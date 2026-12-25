// Dead bodies: solid once they lie, never in anybody's way, struck until they burst at the class's "Gib Cutoff". await __corpses({ max: 12 })
window.__corpses = async (o = {}) => {
  const e = window.__engine, m = e.enemyManager, W = e.collisionWorld, V = e._playerPos.constructor, out = [], bad = [], real = e.fixedUpdate, far = new V(0, -900, 0); e.fixedUpdate = () => {}; const R = __mv();
  try {
    let n = 0;
    for (const en of m.enemies.slice()) {
      if (en.state === 'dead' || !en.root.visible && !en.kind) continue; if (n++ >= (o.max ?? 12)) break;
      en.root.visible = true; const cls = m.classOf(en.id) ?? {}, cut = cls['Gib Cutoff'] ?? null;
      m.applyDamage(en.id, en.hp / Math.max(0.01, en.armorMultiplier) + 1, 'player', 1, 0, true); if (!m.isBody(en.id)) { out.push([en.id, 'burst at once', cut]); continue; }
      for (let i = 0; i < 60 * 8 && !en.lies; i++) { m.fixedUpdate?.(1 / 60, far, null); if (!en.lies) { m.layDown(en, 1 / 60, far); } e.animationSystem.update(1 / 60); }
      if (!en.lies) { bad.push([en.id, 'never solid']); continue; }
      const c = W.chunks.get('corpse_' + en.id); c.geometry.computeBoundingBox(); const b = c.geometry.boundingBox, mid = b.getCenter(new V()), size = b.getSize(new V());
      const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(new V(mid.x, b.max.y + 1, mid.z), new V(0, -1, 0), 3, h);
      // walks across it
      const a = [0, 1.57, 3.14, 4.71].map((yaw) => { R.put(new V(mid.x + Math.sin(yaw) * (Math.max(size.x, size.z) / 2 + 0.3), en.position.y + 0.1, mid.z + Math.cos(yaw) * (Math.max(size.x, size.z) / 2 + 0.3)), yaw); const p0 = R.P.feetPos.clone(); const want = new V(mid.x + Math.sin(yaw) * (Math.max(size.x, size.z) / 2 + 0.3), p0.y, mid.z + Math.cos(yaw) * (Math.max(size.x, size.z) / 2 + 0.3)); W.raycast(new V(p0.x, p0.y + 0.4, p0.z), new V(0, 1, 0), 2.2, h); const inRock = h.hit || p0.distanceTo(want) > 0.15; /* a start inside a rock or wall says nothing about the body */ R.down('KeyW'); let top = -9; R.step(1.6, (P) => { top = Math.max(top, P.feetPos.y); }); R.up(); const p1 = R.P.feetPos.clone(); m.takeAway(en); R.put(p0, yaw); R.down('KeyW'); R.step(1.6); R.up(); const free = R.P.feetPos.distanceTo(p0); en.lies = false; m.layDown(en, 1, far); if (inRock) return [0, 0, 0, 'start inside something'];  return [+p0.distanceTo(p1).toFixed(1), +free.toFixed(1), +(top - p0.y).toFixed(2), p0.toArray().map((v) => +v.toFixed(1)).join(), p1.toArray().map((v) => +v.toFixed(1)).join()]; });
      if (a.some((r) => r[0] < r[1] * 0.6 && r[1] > 2)) bad.push([en.id, 'closes the way', a]);
      let blows = 0; while (m.isBody(en.id) && blows < 60) { m.strikeBody(en.id, 12, 1, 0, true); blows++; }
      if (m.isBody(en.id)) bad.push([en.id, 'does not burst', en.hp, cut]); if (W.chunks.has('corpse_' + en.id)) bad.push([en.id, 'solid after bursting']);
      out.push([en.id, [size.x, size.y, size.z].map((v) => +v.toFixed(2)).join('x'), cut, blows, a[0]]);
    }
  } finally { R.end(); e.fixedUpdate = real; }
  return { out, bad };
};
