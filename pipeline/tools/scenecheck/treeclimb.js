// Can she get onto something that nobody can stand on? Every tree of the level (or what `like` matches): from 8 sides she runs at it, jumps, jumps again
// against it, for `secs`. Told: feet more than 1 m over the ground around the trunk while not in a jump (grounded, sliding, or hanging still). Needs moves.js.
//   await __treeClimb({ like: /tree/i, secs: 4, max: 60, from: 0 }) -> { things, tried, up: [[id, class, side, height, how, [x,y,z]]] }
window.__treeClimb = async (o = {}) => {
  const e = window.__engine, W = e.collisionWorld, R = __mv(), P = R.P, V = P.feetPos.constructor, out = [], sl = () => new Promise((r) => setTimeout(r, 0)), hit = { hit: false, distance: 0, point: new V(), normal: new V() };
  e.fixedUpdate = () => {}; const real = e.render; e.render = () => {}; e.setPaused(true); let tried = 0;
  // trees of their own, and those that are part of the level (their trunks stand in the exported node; an old export has none)
  const things = e.worldManager.getSpawnedEntities().filter((s) => (o.like ?? /tree|palm/i).test(String(s.def.className ?? '')) && s.def.params?.collidable && s.root?.visible).map((s) => [s.def.id, s.def.className, s.def.position]);
  for (const [i, t] of (o.trunks ?? W.chunkList.flatMap((c) => c.trunks ?? [])).entries()) things.push(['level_' + i, 'tree', t]); const all = things.length; things.splice(0, o.from ?? 0); things.length = Math.min(things.length, o.max ?? 60);
  // height over the land itself (its own floor faces, whatever stands on them)
  const Ray = W._ray.constructor, land = (f) => { let best = null; for (const c of W.chunkList) { if (!c.floorOf) continue; for (const q of c.bvh.raycast(new Ray(new V(f.x, f.y + 0.6, f.z), new V(0, -1, 0)), 14)) if (c.floorOf[(q.face.a / 3) | 0] && (best === null || q.distance < best)) best = q.distance; } return best === null ? 99 : best - 0.6; };
  try {
    for (const s of things) for (let k = 0; k < (o.sides ?? 8); k++) {
      const [x, ty, z] = s[2], a = k * Math.PI * 2 / (o.sides ?? 8), d = o.dist ?? 3.2, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
      W.raycast(new V(px, ty + 1.5, pz), new V(0, -1, 0), 6, hit); if (!hit.hit || hit.normal.y < 0.8) continue; const base = hit.point.y;
      R.put(new V(px, base, pz), a); R.step(.2); tried++; let still = 0, best = null; const last = P.feetPos.clone(); let landY = P.feetPos.y;
      const each = () => { const f = P.feetPos, near = Math.hypot(f.x - x, f.z - z) < 2.2, quiet = Math.abs(f.y - last.y) < 0.004; still = quiet && !P.grounded ? still + 1 : 0; last.copy(f);
        if (!near || !(P.grounded || still > 8)) return; const up = land(f); if (up > (o.min ?? 0.7) && up < 90 && (!best || up > best[0])) best = [+up.toFixed(2), P.grounded ? 'stands' : 'hangs', f.toArray().map((q) => +q.toFixed(2))]; };
      // rough play: straight, slanting, with side keys and turns, jumping again as soon as it goes
      const turn = [0, .35, -.35][k % 3], also = [null, 'KeyA', 'KeyD'][(k >> 1) % 3]; P.cameraYaw = P.facingYaw = a + turn; R.down('KeyW'); if (also) R.down(also);
      for (let i = 0; i < (o.secs ?? 4) * 2.5; i++) { if (o.rough) { P.cameraYaw = Math.atan2(P.feetPos.x - x, P.feetPos.z - z) + turn * (i % 2 ? 1 : -1); } R.step(i % 3 ? .3 : .42, each); R.down('Space'); R.step(.06, each); R.up('Space'); } R.up('KeyW', 'KeyA', 'KeyD'); R.step(.5, each);
      if (best) out.push([s[0], s[1], k, ...best]); if (tried % 6 === 0) await sl();
    }
  } finally { R.end(); delete e.render; if (e.render !== real) e.render = real; e.setPaused(false); }
  return { all, things: things.length, tried, up: out };
};
