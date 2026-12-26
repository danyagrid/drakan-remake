// Does any part of a tree carry her, however she got there? Drops her on every surface that stands over the land near each trunk and lets her be for `secs`.
// Told: places that hold her more than `min` m over the land. Needs moves.js.   await __treeStand({ trunks: [[x,y,z]], step: .6, wide: 3 }) -> { trees, tried, held: [[tree, up, how, [x,y,z], normal y, chunk]] }
window.__treeStand = async (o = {}) => {
  const e = window.__engine, W = e.collisionWorld, R = __mv(), P = R.P, V = P.feetPos.constructor, Ray = W._ray.constructor, down = new V(0, -1, 0), held = [], sl = () => new Promise((r) => setTimeout(r, 0));
  e.fixedUpdate = () => {}; const real = e.render; e.render = () => {}; e.setPaused(true); let tried = 0;
  // `toggled`: first switch every tree off and on again, as the level's own scripts do while she walks about (they lost their mark that way)
  const ls = Object.values(e).find((v) => v && v.hiddenIds && v.setVisible); if (o.toggled) for (const q of e.worldManager.getSpawnedEntities()) if (/tree|palm/i.test(String(q.def.className ?? '')) && q.def.params?.collidable) { ls.setVisible(q.def.id, false); ls.setVisible(q.def.id, true); }
  const own = e.worldManager.getSpawnedEntities().filter((s) => /tree|palm/i.test(String(s.def.className ?? '')) && s.def.params?.collidable && s.root?.visible).map((s) => [s.def.id, s.def.position]);
  const trees = [...own, ...(o.trunks ?? W.chunkList.flatMap((c) => c.trunks ?? [])).map((t, i) => ['level_' + i, t])].slice(o.from ?? 0, (o.from ?? 0) + (o.max ?? 40)), wide = o.wide ?? 3, step = o.step ?? 0.6;
  const all = (x, y, z, far) => W.chunkList.flatMap((c) => c.bvh.raycast(new Ray(new V(x, y, z), down), 2).map((q) => ({ y: q.point.y, d: q.distance, n: q.face.normal.y, land: !!(c.floorOf && c.floorOf[(q.face.a / 3) | 0]), id: c.id }))).filter((q) => q.d < far).sort((a, b) => a.d - b.d);
  try {
    for (const [name, [tx, ty, tz]] of trees) for (let dx = -wide; dx <= wide; dx += step) for (let dz = -wide; dz <= wide; dz += step) {
      const x = tx + dx, z = tz + dz, col = all(x, ty + (o.high ?? 7), z, (o.high ?? 7) + 4), g = col.find((q) => q.land); if (!g) continue;
      for (const q of col) { if (q.land || q.y - g.y < (o.min ?? 0.7) || Math.abs(q.n) < 0.2) continue; tried++;
        R.put(new V(x, q.y + 0.05, z), 0); R.step(o.secs ?? 0.5); const f = P.feetPos, y0 = f.y; R.step(0.15); const under = all(f.x, f.y + 0.6, f.z, 16).find((k) => k.land), up = under ? f.y - under.y : 0;
        if (up > (o.min ?? 0.7) && Math.abs(f.y - y0) < 0.01) held.push([name, +up.toFixed(2), P.grounded ? 'stands' : 'hangs', f.toArray().map((k) => +k.toFixed(1)), +q.n.toFixed(2), q.id]); if (tried % 20 === 0) await sl(); }
    }
  } finally { R.end(); delete e.render; if (e.render !== real) e.render = real; e.setPaused(false); }
  return { trees: trees.length, tried, held };
};
