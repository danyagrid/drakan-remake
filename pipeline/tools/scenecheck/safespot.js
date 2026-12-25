// Does she ever fall through or into nothing after a load or a respawn? Needs boot.js. Nothing is written into a save slot.
//   await __safeSpots({ step: 9 })   puts her back at every kind of place she can stand, as a checkpoint does, and watches 1.5 s
//   await __safeMovers()             stands on everything that moves, lets it move on, then puts her back there
//   await __safeLoads({ n: 6 })      the real thing: snapshot, load the level with it, watch 3 s of the real game
window.__stand = () => { const e = window.__engine, V = e._playerPos.constructor, W = e.collisionWorld; return { e, V, W, P: e.onFootMode, down: (x, y, z, far = 400) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(new V(x, y, z), new V(0, -1, 0), far, h); return h.hit ? h : null; } }; };
window.__safeSpots = async (o = {}) => {
  const { e, V, P, down } = __stand(), R = __mv(), bad = [], b = e.worldManager.activeLevel.chunks, step = o.step ?? 9; let n = 0, stood = 0; const refused = [], real = e.fixedUpdate; e.fixedUpdate = () => {};
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const c of b) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c.bounds[0][i]); hi[i] = Math.max(hi[i], c.bounds[1][i]); }
  const spots = []; for (let x = lo[0] + step / 2; x < hi[0]; x += step) for (let z = lo[2] + step / 2; z < hi[2]; z += step) { let y = hi[1] + 2; for (let k = 0; k < 6; k++) { const h = down(x, y, z, y - lo[1] + 5); if (!h) break; if (h.normal.y > 0.7) spots.push(new V(x, h.point.y, z)); y = h.point.y - 0.6; } }
  const max = o.max ?? 1500, every = Math.max(1, spots.length / max);
  try {
    for (let i = 0; i < spots.length; i += every) {
      const p = spots[Math.floor(i)]; n++; P.placeAtSpawn({ position: [p.x, p.y + 0.05, p.z], rotationY: 0 }); R.step(0.4); if (!P.isSafeGround()) continue; stood++;
      const a = P.feetPos.clone(); if (P.canStandAt && !P.canStandAt([a.x, a.y + 0.05, a.z])) refused.push(a.toArray().map((v) => +v.toFixed(1)).join()); P.placeAtSpawn({ position: [a.x, a.y + 0.05, a.z], rotationY: 1 }); R.step(1.5); const f = P.feetPos; if (a.y - f.y > 0.8 && Math.hypot(a.x - f.x, a.z - f.z) < (a.y - f.y) * 0.7 || !Number.isFinite(f.y)) bad.push([a.toArray().map((v) => +v.toFixed(1)).join(), 'fell', +(a.y - f.y).toFixed(1)]);
      if (n % 50 === 0) await new Promise((r) => setTimeout(r));
    }
  } finally { R.end(); e.fixedUpdate = real; }
  return { level: e.activeLevelId, spots: spots.length, tried: n, stood, refused: refused.length, refusedAt: refused.slice(0, 6), bad };
};
window.__safeMovers = async () => {
  const { e, V, W, P } = __stand(), z = (ms) => new Promise((r) => setTimeout(r, ms)), out = [], bad = [], L = e.levelLogic;
  const box = (id) => { const c = W.chunks.get('prop_' + id); if (!c) return null; c.geometry.computeBoundingBox(); return c.geometry.boundingBox; };
  const top = (bx) => { for (const u of [0.5, 0.25, 0.75, 0.1, 0.9]) for (const w of [0.5, 0.25, 0.75, 0.1, 0.9]) { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(new V(bx.min.x + (bx.max.x - bx.min.x) * u, bx.max.y + 0.4, bx.min.z + (bx.max.z - bx.min.z) * w), new V(0, -1, 0), bx.max.y - bx.min.y + 0.5, h); if (h.hit && h.normal.y > 0.7) return h.point; } return null; };
  for (const m of L.movers.values()) {
    const id = m.ent.def.id, was = m.progress, run = m.running; if (!box(id)) continue;
    for (const far of [1, 0.5]) {
      m.running = false; m.progress = was; L.poseMover(m); L.refreshCollision(m); const at = top(box(id)); if (!at) break;
      e.combatSystem.reset(); P.placeAtSpawn({ position: [at.x, at.y + 0.05, at.z], rotationY: 0 }); await z(80); if (!P.isSafeGround()) break;
      Object.assign(e.checkpoint, { valid: true, position: [at.x, at.y + 0.05, at.z] }); m.progress = was > 0.5 ? was - far : was + far; L.poseMover(m); L.refreshCollision(m);
      e.combatSystem.dieInWaterfall(); await z(60); Object.assign(e.checkpoint, { valid: true, position: [at.x, at.y + 0.05, at.z] }); e.continueFromCheckpoint(); const y = P.feetPos.y; let low = y; for (let i = 0; i < 24; i++) { await z(50); low = Math.min(low, P.feetPos.y); }
      const row = [id, far, +(y - low).toFixed(1), P.isGrounded() || P.isSwimming()]; out.push(row); if (row[2] > 0.8 || !row[3]) bad.push(row);
    }
    m.progress = was; m.running = run; L.poseMover(m); L.refreshCollision(m);
  }
  e.combatSystem.reset(); return { level: e.activeLevelId, movers: L.movers.size, tried: out.length, bad };
};
window.__safeLoads = async (o = {}) => {
  const { e, V, P, down } = __stand(), z = (ms) => new Promise((r) => setTimeout(r, ms)), out = [], bad = [], level = e.activeLevelId; const list = o.at ?? [];
  if (!list.length) { const pts = [...e.worldManager.activeLevel.entities].filter((x) => x.position && !/zone|trigger|light|sound/.test(x.type)).sort((a, b) => (a.id < b.id ? -1 : 1)); for (let i = 0; i < pts.length && list.length < (o.n ?? 6); i += Math.ceil(pts.length / (o.n ?? 6))) { const p = pts[i].position, h = down(p[0] + 1, p[1] + 1.5, p[2], 6); if (h && h.normal.y > 0.7) list.push([p[0] + 1, h.point.y + 0.05, p[2]]); } }
  for (const at of list) {
    e.combatSystem.reset(); P.placeAtSpawn({ position: at, rotationY: 0 }); e._lastGround.valid = false; const game = e.snapshotGame(); game.player.position = [...at]; game.player.mode = 'on_foot'; if (game.arokh) game.arokh.riding = null;
    await e.loadActiveLevel(level, false, false, JSON.parse(JSON.stringify(game))); let low = 1e9; const trail = []; for (let i = 0; i < 60; i++) { await z(50); low = Math.min(low, P.feetPos.y); if (i % 10 === 0) trail.push(+P.feetPos.y.toFixed(2)); }
    const drop = at[1] - low; out.push([at.map((v) => +v.toFixed(1)).join(), +drop.toFixed(2)]); if (drop > 0.8) bad.push([at.map((v) => +v.toFixed(1)).join(), trail]);
  }
  return { level, out, bad };
};
