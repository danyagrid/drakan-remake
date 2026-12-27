// 27 Dec 2026: can she fall out of the world near a place? Every spot round it where a standing body rests by itself is a start; from each she runs, waddles, rolls and
// jumps in 8 directions with her own movement. A fall = 12 m or more below her start with nothing under her.
//   await __edgeFall([x, y, z], { round: 5 }) -> { starts, falls: [[start, how, yaw, end]], ground: m2 reachable on foot from the place (capped), edge, columns }
window.__edgeFall = async (c, o = {}) => {
  const e = window.__engine, F = e.onFootMode, I = F.input, CW = e.collisionWorld, V = F.feetPos.constructor, own = e.fixedUpdate, falls = [], starts = [], r = o.round ?? 5, t0 = performance.now(), D = new V(0, -1, 0), hit = { hit: false, point: new V(), normal: new V(), distance: 0 };
  const put = (p) => { F.feetPos.set(...p); F.prevFeetPos.copy(F.feetPos); F.velocity.set(0, 0, 0); F.tall = 1.65; F.freeFeet?.set(1e9, 0, 0); F.stillFeet?.set(1e9, 0, 0); I.keysDown.clear(); }, under = () => { hit.hit = false; CW.raycast(F.feetPos.clone().add(new V(0, 0.5, 0)), D, 400, hit); return hit.hit; };
  const cells = async (box, n) => { try { await window.__reachWalk({ start: [c[0], c[1] + 0.1, c[2]], targets: {}, step: 0.5, maxNodes: n, untilReached: false, box }); return window.__reachWalkCells(); } catch (x) { return []; } };
  const wide = await cells([[c[0] - 60, c[1] - 30, c[2] - 60], [c[0] + 60, c[1] + 30, c[2] + 60]], 6000); e.combatSystem.invulnerable = true; e.fixedUpdate = () => {};
  try {
    for (const p of wide) if (Math.hypot(p[0] - c[0], p[2] - c[2]) < r && Math.abs(p[1] - c[1]) < 4 && !starts.some((s) => Math.hypot(s[0] - p[0], s[2] - p[2]) < 0.8)) { put([p[0], p[1] + 0.05, p[2]]); for (let i = 0; i < 40; i++) F.fixedUpdate(1 / 60); if (Math.hypot(F.feetPos.x - p[0], F.feetPos.z - p[2]) < 0.3 && Math.abs(F.feetPos.y - p[1]) < 0.4) starts.push(F.feetPos.toArray()); }
    for (const s of starts) { if (performance.now() - t0 > (o.secs ?? 70) * 1000) break; for (const [how, ...keys] of [['run', 'KeyW'], ['waddle', 'KeyC', 'ShiftLeft', 'KeyW'], ['roll', 'KeyC', 'KeyW'], ['jump', 'KeyW', 'Space']]) for (let y = 0; y < 8; y++) {
      put(s); for (let i = 0; i < 6; i++) F.fixedUpdate(1 / 60); F.cameraYaw = y * Math.PI / 4; for (const k of keys) I.keysDown.add(k); for (let i = 0; i < 150; i++) { if (how === 'jump') { if (i % 20 === 0) I.keysDown.delete('Space'); else I.keysDown.add('Space'); } F.fixedUpdate(1 / 60); }
      if (F.feetPos.y < s[1] - 12 && !under()) falls.push([s.map((q) => +q.toFixed(2)), how, y, F.feetPos.toArray().map((q) => +q.toFixed(1))]); } await new Promise((z) => setTimeout(z, 0)); }
  } finally { e.fixedUpdate = own; I.keysDown.clear(); }
  return { starts: starts.length, tried: Math.round((performance.now() - t0) / 1000), n: falls.length, falls: falls.slice(0, 12), ground: Math.round(wide.length / 4), from: wide.length ? [0, 1, 2].map((k) => [Math.min(...wide.map((q) => q[k])), Math.max(...wide.map((q) => q[k]))].map((q) => +q.toFixed(1))) : null };
};
// Is there an open way through the air from the place to where the level is played (its start, or `goal`)? Cells of `grid` m, only over ground (nothing below = outside the world).
//   __airWay([x, y, z], { goal, grid: 2, max: 150000 }) -> { reached, cells, nearest, start: over ground and free? }
window.__airWay = async (c, o = {}) => {
  const e = window.__engine, CW = e.collisionWorld, V = e.onFootMode.feetPos.constructor, G = o.grid ?? 2, goal = o.goal ?? e.onFootMode.feetPos.toArray(), D = new V(0, -1, 0), a = new V(), d = new V(), hit = { hit: false, point: new V(), normal: new V(), distance: 0 };
  const at = (k) => [c[0] + k[0] * G, c[1] + 1.2 + k[1] * G, c[2] + k[2] * G], free = (p, q) => { a.set(...p); d.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); const L = d.length(); hit.hit = false; CW.raycast(a, d.divideScalar(L), L, hit); return !hit.hit; }, over = (p) => { hit.hit = false; CW.raycast(a.set(...p), D, 300, hit); return hit.hit; };
  const seen = new Set(['0,0,0']), q = [[0, 0, 0]]; let near = 1e9, best = null, h = 0; const first = over(at([0, 0, 0])); const t0 = performance.now(), top = (o.up ?? 40);
  for (; h < q.length && q.length < (o.max ?? 150000) && performance.now() - t0 < (o.secs ?? 80) * 1000; h++) { const k = q[h], p = at(k), g = Math.hypot(...p.map((v, i) => v - goal[i])); if (g < near) { near = g; best = p; } if (g < 6) break; for (const s of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const n = [k[0] + s[0], k[1] + s[1], k[2] + s[2]], id = n.join(); if (seen.has(id) || n[1] * G > top) continue; const r = at(n); if (!free(p, r) || !over(r)) continue; seen.add(id); q.push(n); } if (h % 4000 === 0) await new Promise((z) => setTimeout(z, 0)); }
  return { reached: near < 6, cells: q.length, ended: h >= q.length, near: +near.toFixed(1), best: best?.map((v) => +v.toFixed(1)), goal: goal.map((v) => +v.toFixed(1)), over: first };
};
