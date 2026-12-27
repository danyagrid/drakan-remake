// Does her body go through a wall? From floor places round given spots she runs, jumps and keeps jumping at the walls in every direction; every step in which her
// waist or her chest passes a face of the world is a fault (owner, 26 Dec 2026: "you can go through the wall in the celler behind the unreachable lever if you
// jump"). Needs moves.js.
//   await __wallPass([[x,y,z], ...], { round: 5, step: 1.5, dirs: 12, ms: 60000 }) -> { places, tries, through: [[try, from, to, face normal, height, how]] }
window.__wallPass = async (spots, o = {}) => {
  const e = window.__engine, W = e.collisionWorld, R = __mv(), P = R.P, V = P.feetPos.constructor, down = new V(0, -1, 0), t0 = performance.now(), f2 = (v) => [v.x, v.y, v.z].map((q) => +q.toFixed(2));
  const cast = (a, d, far) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(a, d, far, h); return h; }; const spawn = P.feetPos.clone();
  e.fixedUpdate = () => {}; e.render = () => {}; e.setPaused(true); const through = [], places = [], seen = new Set(); let tries = 0, out = false; const step = o.step ?? 1.5, round = o.round ?? 5, dirs = o.dirs ?? 12;
  const hows = { jump: [['KeyW'], 0.15], leap: [['KeyW', 'KeyD'], 0], hop: [['KeyA'], 0], back: [['KeyS'], 0] };
  try {
    for (const s of spots) { // the places that hang together with the spot: from floor to floor with nothing between
      const list = [new V(...s)]; const g0 = cast(list[0].clone().setY(s[1] + 0.5), down, 5); if (!g0.hit) continue; list[0].y = g0.point.y;
      for (let i = 0; i < list.length && list.length < 90; i++) for (let k = 0; k < 4; k++) { const d = new V([1, 0, -1, 0][k], 0, [0, 1, 0, -1][k]), a = list[i].clone().setY(list[i].y + 0.9); if (cast(a, d, step + 0.3).hit) continue;
        const q = a.addScaledVector(d, step), g = cast(q, down, 2.4); if (!g.hit || g.normal.y < 0.7) continue; const n = g.point.clone(), key = `${n.x.toFixed(0)},${n.y.toFixed(0)},${n.z.toFixed(0)}`; if (seen.has(key) || Math.hypot(n.x - s[0], n.z - s[2]) > round) continue; seen.add(key); list.push(n); }
      places.push(...list);
    }
    for (const p of places) for (let k = 0; k < dirs && !out; k++) {
      const yaw = k * 2 * Math.PI / dirs, d = new V(-Math.sin(yaw), 0, -Math.cos(yaw)), wall = cast(p.clone().setY(p.y + 0.9), d, 2.2); if (!wall.hit && !cast(p.clone().setY(p.y + 1.5), d, 2.2).hit) continue;
      for (const [how, [keys, wait]] of Object.entries(hows)) {
        if (o.hows && !o.hows.includes(how)) continue; if (performance.now() - t0 > (o.ms ?? 60000)) { out = true; break; } tries++;
        R.up(); P.placeAtSpawn({ position: [p.x, p.y + 0.03, p.z], rotationY: yaw }); P.cameraYaw = P.facingYaw = yaw + (how === 'back' ? Math.PI : how === 'hop' ? -Math.PI / 2 : how === 'leap' ? Math.PI / 4 : 0); R.step(0.1); let last = P.feetPos.clone(), bad = null;
        const each = () => { const f = P.feetPos; if (!bad && f.distanceTo(last) < 1.5) for (const h of [0.5, 0.9, 1.4]) { const a = last.clone().setY(last.y + h), v = f.clone().sub(last), far = v.length(); if (far < 1e-4) break; v.divideScalar(far); let c = cast(a, v, far); if (!c.hit) c = cast(a.clone().addScaledVector(v, far), v.clone().negate(), far); if (c.hit && Math.abs(c.normal.y) < 0.6) { bad = [f2(last), f2(f), f2(c.normal), h, how, yaw.toFixed(2)]; break; } } last = f.clone(); };
        R.down(...keys); R.step(wait, each); for (let j = 0; j < 3; j++) { R.down('Space'); R.step(0.1, each); R.up('Space'); R.step(0.6, each); } R.up(); if (bad) through.push([...bad, 'ends', f2(P.feetPos)]);
      }
      if (tries % 16 === 0) await new Promise((r) => setTimeout(r, 0));
    }
  } finally { R.end(); delete e.render; P.placeAtSpawn({ position: [spawn.x, spawn.y, spawn.z], rotationY: 0 }); e.setPaused(false); }
  return { places: places.length, tries, stopped: out, n: through.length, through: through.slice(0, 40) };
};
// `held`: steps the engine itself stopped at a face; `heldRunning`: most of them in a row (over 30: is she stuck there?).
// Wild play at one place: random keys, mostly towards the walls, with jumps; every face of the world (walls, slopes, vaults) that her waist, chest or head passes.
//   (no spots: beside the things of the level that have a roof over them)
//   await __wallAbuse([[x,y,z], ...] | null, { ms: 60000, stay: 6, seed: 1 }) -> { steps, through: [[s, from, to, normal, height, clip, keys]], far: [places over `stay` m away] }
window.__wallAbuse = async (spots, o = {}) => {
  const e = window.__engine, W = e.collisionWorld, R = __mv(), P = R.P, V = P.feetPos.constructor, t0 = performance.now(), f2 = (v) => [v.x, v.y, v.z].map((q) => +q.toFixed(2)); let s = o.seed ?? 1; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const cast = (a, d, far) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(a, d, far, h); return h; }; const spawn = P.feetPos.clone(), through = []; let steps = 0, t = 0, quiet = 0, keys = [], held = 0, heldMost = 0, heldWas = 0, stuck = 0, stuckAt = null; const trail = [], heldFrom = P.heldBack ?? 0;
  const all = ['KeyW', 'KeyW', 'KeyA', 'KeyD', 'KeyS', 'Space', 'Space', 'ShiftLeft', 'KeyC', 'AltLeft']; e.fixedUpdate = () => {}; e.render = () => {}; e.setPaused(true);
  if (!Array.isArray(spots)) { // rooms: beside things with a floor under and a roof over them, spread over the level
    const all = []; for (const x of e.worldManager.getSpawnedEntities()) { const q = x.def.position; if (/light|trigger|sound/.test(x.def.type)) continue; for (const [dx, dz] of [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) { const a = new V(q[0] + dx, q[1] + 1, q[2] + dz), g = cast(a, new V(0, -1, 0), 2.5); if (!g.hit || g.normal.y < 0.8) continue; const y = g.point.y, r = cast(new V(a.x, y + 0.5, a.z), new V(0, 1, 0), 5); if (!r.hit || r.distance < 1.6) continue; const p = [a.x, y, a.z]; if (all.every((b) => Math.hypot(b[0] - p[0], b[2] - p[2]) > 5)) all.push(p); break; } }
    spots = all.filter((_, i) => i % Math.max(1, Math.ceil(all.length / (spots?.n ?? 40))) === 0); if (!spots.length) { R.end(); delete e.render; e.setPaused(false); return { steps: 0, n: 0, rooms: 0, through: [] }; }
  }
  try {
    for (let round = 0; performance.now() - t0 < (o.ms ?? 60000); round++) {
      const at = new V(...spots[round % spots.length]), g = cast(at.clone().setY(at.y + 0.5), new V(0, -1, 0), 5); if (g.hit) at.y = g.point.y; R.up(); P.placeAtSpawn({ position: [at.x, at.y + 0.03, at.z], rotationY: rnd() * 6.28 }); R.step(0.15); let last = P.feetPos.clone(), yaw = rnd() * 6.28;
      let tallWas; const each = () => { steps++; t += 1 / 60; if ((P.heldBack ?? 0) > heldWas) { heldWas = P.heldBack; held++; if (held > heldMost) { heldMost = held; stuckAt = f2(P.feetPos); } } else held = 0; trail.push([...f2(P.feetPos), +P.velocity.y.toFixed(1), R.clips.at(-1), P.grounded ? "g" : ""]); if (trail.length > 60) trail.shift(); const f = P.feetPos, v = f.clone().sub(last), far = v.length(); if (far > 1e-4 && t > quiet) { v.divideScalar(far); const top = Math.min(P.tall ?? 9, tallWas ?? 9); tallWas = P.tall; for (const h of [0.35, 0.5, 0.9, 1.3]) { if (h > top - 0.1) break; /* crouched or rolling she is lower (27 Dec 2026) */ const a = last.clone().setY(last.y + h); let c = cast(a, v, far); if (!c.hit) c = cast(a.clone().addScaledVector(v, far), v.clone().negate(), far); if (c.hit && c.normal.y < 0.5) { through.push([+t.toFixed(1), f2(last), f2(f), f2(c.normal), h, R.clips.at(-1), keys.join('+')]);  if (through.length < 6) through.at(-1).push(trail.slice(-24).map((x) => x.join(" "))); quiet = t + 1; break; } } } last = f.clone(); };
      for (let k = 0; k < 40; k++) { keys = [...new Set(Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => all[Math.floor(rnd() * all.length)]))]; if (rnd() < 0.3) yaw = rnd() * 6.28; P.cameraYaw = yaw += (rnd() - 0.5) * 0.8; R.down(...keys); R.step(0.05 + rnd() * 0.5, each); R.up(...keys); R.step(0.02, each); if (P.feetPos.distanceTo(at) > (o.stay ?? 6)) break; }
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally { R.end(); delete e.render; P.placeAtSpawn({ position: [spawn.x, spawn.y, spawn.z], rotationY: 0 }); e.setPaused(false); }
  return { steps, rooms: spots.length, held: (P.heldBack ?? 0) - heldFrom, heldRunning: heldMost, stuckAt, n: through.length, through: through.slice(0, 40) };
};
