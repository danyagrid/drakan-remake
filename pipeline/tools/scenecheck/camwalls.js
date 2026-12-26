// Does the picture ever look through a wall? (owner, 25 Dec 2026: "you can move your camera so that youll see through walls")
// She is put close to walls all over the level, looks round in 16 directions and 6 heights, also when the camera comes quickly from open space, and
// from her shoulder every corner of the picture's front edge must be in free sight.
//   await __camWalls({ places: 300 }) -> { level, places, views, bad, thin, share, worst: [[x,y,z, yaw, pitch, hidden metres, camera distance]] }; bad: the middle or two corners are cut off, thin: one corner only
window.__camWalls = async (o = {}) => {
  const e = window.__engine, F = e.onFootMode, W = e.collisionWorld, V = F.feetPos.constructor, cam = e.rendererManager.camera, z = (ms) => new Promise((r) => setTimeout(r, ms));
  if (e.controlModes.getActiveModeId() !== 'on_foot') { e.controlModes.setMode('on_foot'); await z(500); }
  const keep = e.fixedUpdate, draw = e.render; e.fixedUpdate = () => {}; e.render = () => {};
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, H = () => ({ hit: false, distance: 0, point: new V(), normal: new V() });
  const h = H(), solve = { ...(F._solve ?? F.solveResult ?? {}) }, down = new V(0, -1, 0), dir = new V(), c = new V(), out = [], spots = [];
  try {
    const seeds = [...e.levelLogic.entities.values()].map((x) => x.root.position.clone()); seeds.push(...[...e.enemyManager.enemiesById.values()].map((x) => x.position.clone()));
    for (let n = 0; n < seeds.length * 6 && spots.length < (o.places ?? 300); n += 1) {
      const p = seeds[Math.floor(rnd() * seeds.length)].clone(); p.y += 1.2; const a = rnd() * 6.283; dir.set(Math.sin(a), 0, Math.cos(a)); W.raycast(p, dir, 9, h);
      if (!h.hit) continue; p.addScaledVector(dir, Math.max(0, h.distance - 0.42)); W.raycast(p, down, 4, h); if (!h.hit || h.normal.y < 0.6) continue; p.y -= h.distance;
      let free = true; for (let i = 0; i < 12 && free; i += 1) for (const y of [0.45, 1, 1.6]) { c.copy(p).setY(p.y + y); dir.set(Math.sin(i * 0.5236), 0, Math.cos(i * 0.5236)); W.raycast(c, dir, 0.33, h); if (h.hit) { free = false; break; } }
      if (free) { c.copy(p).setY(p.y + 0.3); W.raycast(c, new V(0, 1, 0), 1.6, h); if (!h.hit) spots.push(p); }
    }
    let views = 0, bad = 0, thin = 0; const far = F.targetCamDist;
    for (const p of spots) {
      F.feetPos.copy(p); F.prevFeetPos.copy(p); F.blendActive = false;
      for (let i = 0; i < 16; i += 1) for (const pitch of [-0.5, -0.2, 0.05, 0.28, 0.7, 1.1]) {
        F.cameraYaw = i * 0.3927 + 0.1; F.cameraPitch = pitch; F.currentCamDist = far; F.updateCamera(cam, 1, 1 / 60); cam.updateMatrixWorld(true); views += 1; let worst = 0, cut = 0;
        for (const [x, y] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          c.set(x, y, -1).unproject(cam); dir.copy(c).sub(F._pivotPos); const d = dir.length(); dir.divideScalar(d); W.raycast(F._pivotPos, dir, d, h); if (h.hit && d - h.distance > 0.01) { worst = Math.max(worst, d - h.distance); cut += x === 0 ? 2 : 1; }
        }
        if (worst && cut < 2) thin += 1; // one corner behind a thin post or a chain
        if (cut >= 2) { bad += 1; out.push([...p.toArray().map((v) => +v.toFixed(2)), +F.cameraYaw.toFixed(2), pitch, +worst.toFixed(3), +F.currentCamDist.toFixed(2)]); }
      }
      if (spots.indexOf(p) % 40 === 0) await z(0);
    }
    return { level: e.activeLevelId, places: spots.length, views, bad, thin, share: +(100 * bad / Math.max(1, views)).toFixed(3), worst: out.sort((a, b) => b[5] - a[5]).slice(0, 6) };
  } finally { delete e.fixedUpdate; if (e.fixedUpdate !== keep) e.fixedUpdate = keep; delete e.render; if (e.render !== draw) e.render = draw; }
};
