// Every person of a scene, every frame, nothing left out: jumps and sinking of the whole body (owner, 25 Dec 2026: Rynn's hop in 1.1 and the spear
// scene in 1.2a, both reported clean by heights.js, which leaves out held actors, moving ones and the frames at a cut).
//   await __bodies(id, { rate: 60 | 30 | 'uneven', only: /Rynn/, from, until, raw: true })
//     -> { people: { name: { jumps: [[t, m up or down in one frame, m sideways, at a cut?, seen?, clip]], low: [[from, to, deepest m under the floor, seen, clip]], high: [...] } } }
// 'uneven': pictures of 16, 33 and 80 ms by turns, as on a busy PC. Heights: the first bone (hips) and the lowest skin point over the floor.
window.__bodies = async (id, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), cam = e.rendererManager.camera;
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(60); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 300 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
  const tr = c.activeTrack; if (!tr) return 'not played';
  const v = new V(), h = new V(), S = new Map(), wasCam = cam.position.clone(), hit = { hit: false, distance: 0, point: new V(), normal: new V() }, down = new V(0, -1, 0), uneven = [16, 33, 16, 80, 16, 16, 33, 50, 16, 80].map((x) => x / 1000); let n = 0;
  e.setPaused(true); const draw = e.render; e.render = () => {};
  const bone = (root) => { let b = null; root.traverse((x) => { if (!b && x.isBone) b = x; }); return b; };
  const low = (root) => { let l = 1e9; root.traverse((m) => { if (!m.isSkinnedMesh || !m.visible) return; m.skeleton.update(); const k = m.geometry.attributes.position.count; for (let i = 0; i < k; i += 7) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < l) l = v.y; } }); return l; };
  try {
    while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.until ?? 1e9) - 0.02) {
      const dt = o.rate === 'uneven' ? uneven[n % 10] : 1 / (o.rate ?? 60); c.update(dt); if (++n % 40 === 0) await sleep(0); if (c.activeTrack !== tr || !c.actors) break; if (c.activeElapsed < (o.from ?? 0)) continue;
      cam.updateMatrixWorld(true); const cut = wasCam.distanceTo(cam.position) > 0.6; wasCam.copy(cam.position);
      for (const a of c.actors.actors) {
        if (!a.root || !(a.hips ??= bone(a.root)) || !a.body || o.only && !o.only.test(a.data.name)) continue; let shown = true; for (let x = a.root; x; x = x.parent) if (!x.visible) shown = false; if (!shown) continue;
        a.root.updateMatrixWorld(true); a.hips.getWorldPosition(h); const l = low(a.root); hit.hit = false; e.collisionWorld.raycast(v.set(h.x, h.y + 0.6, h.z), down, 8, hit); const y = h.y, x = h.x, z = h.z, f = hit.hit ? hit.point.y : null;
        const seen = h.project(cam), see = Math.abs(seen.x) < 1.1 && Math.abs(seen.y) < 1.2 && seen.z < 1; if (!S.has(a)) S.set(a, []);
        S.get(a).push([+c.activeElapsed.toFixed(3), +y.toFixed(3), l < 1e8 ? +l.toFixed(3) : y, f === null ? null : +f.toFixed(3), cut, see, a.body.getClip().name, +x.toFixed(3), +z.toFixed(3), dt]);
      }
    }
  } finally { e.render = draw; delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(60); } }
  const people = {}, raw = {};
  for (const [a, r] of S) {
    const jumps = [], spans = { low: [], high: [] };
    for (let i = 1; i < r.length; i++) {
      const p = r[i - 1], q = r[i], dy = q[1] - p[1], side = Math.hypot(q[7] - p[7], q[8] - p[8]), near = []; // against the speed of the pictures round it
      for (let k = Math.max(1, i - 5); k < Math.min(r.length, i + 6); k++) if (k !== i) near.push(Math.abs(r[k][1] - r[k - 1][1]) / r[k][9]); near.sort((m, w) => m - w); const usual = (near[near.length >> 1] ?? 0) * q[9];
      if (Math.abs(dy) > 0.05 + 2.5 * usual || side > 0.25 + 6 * q[9]) jumps.push([q[0], +dy.toFixed(2), +side.toFixed(2), q[4], q[5], p[6] === q[6] ? q[6] : `${p[6]}>${q[6]}`]);
    }
    for (const [k, bad, off] of [['low', (x) => x[3] !== null && x[2] < x[3] - 0.12, (x) => x[2] - x[3]], ['high', (x) => x[3] !== null && x[2] > x[3] + 0.15, (x) => x[2] - x[3]]]) {
      let s = null; for (const x of [...r, null]) { if (x && bad(x)) { s ??= [x[0], x[0], 0, 0, x[6]]; s[1] = x[0]; if (Math.abs(off(x)) > Math.abs(s[2])) s[2] = +off(x).toFixed(2); if (x[5]) s[3]++; } else if (s) { if (s[3] > 0 || o.unseen) spans[k].push(s); s = null; } }
    }
    const name = a.data.name; if (jumps.length || spans.low.length || spans.high.length) people[name] = { jumps: jumps.slice(0, 30), low: spans.low.slice(0, 14), high: spans.high.slice(0, 14) }; if (o.raw) raw[name] = r;
  }
  return { id, frames: n, count: S.size, people, ...(o.raw ? { raw } : {}) };
};
