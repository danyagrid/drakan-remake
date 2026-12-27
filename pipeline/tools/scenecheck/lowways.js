// 27 Dec 2026: low passages of a whole level. Floors with 0.75 to 1.65 m of air over them that join two places where Rynn can stand; then she goes
// (Also openings in walls without thickness, which nothing seen from above shows: the spiders' hole was one.) She goes
// through with her own movement, both ways: on foot, waddling (C + Shift + W), rolling (C + W).
//   await __lowWays({ part: 0, of: 1, secs: 60 }) -> { columns, low, clusters, ways: [{ at, high, wide, there, back, from, to }], cut }
window.__lowWays = async (o = {}) => {
  const e = window.__engine, CW = e.collisionWorld, V = e._playerPos.constructor, F = e.onFootMode, G = o.grid ?? 0.6, S = 0.3, t0 = performance.now(), chunks = CW.chunkList, sl = () => new Promise((r) => setTimeout(r, 0));
  const boxOf = (c) => { if (!c.geometry.boundingBox) c.geometry.computeBoundingBox(); return c.geometry.boundingBox; }; // (doors and lifts come and go in the list)
  const lo = new V(1e9, 1e9, 1e9), hi = new V(-1e9, -1e9, -1e9); for (const c of chunks) if (!c.noFooting) { lo.min(boxOf(c).min); hi.max(boxOf(c).max); }
  if (o.box) { lo.set(...o.box[0]); hi.set(...o.box[1]); }
  const Ray = CW._downRay.constructor, ray = new Ray(new V(), new V(0, -1, 0)), top = hi.y + 1;
  // Every surface under a place, from the top: [height, faces up?]
  const column = (x, z, y1 = top, y0 = lo.y - 1) => { ray.origin.set(x, y1, z); const h = []; for (let i = 0; i < chunks.length; i++) { const c = chunks[i], b = boxOf(c); if (c.noFooting || x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z || b.min.y > y1 || b.max.y < y0) continue; for (const q of c.bvh.raycast(ray, 2, 0, y1 - y0)) h.push([q.point.y, q.face.normal.y]); } return h.sort((a, b) => b[0] - a[0]); };
  // Floors there: [height, air over it]
  const floors = (h) => { const out = []; for (let i = 0; i < h.length; i++) { if (h[i][1] < 0.47) continue; let up = 99; for (let j = i - 1; j >= 0; j--) if (h[j][0] - h[i][0] > 0.03) { up = h[j][0] - h[i][0]; break; } out.push([h[i][0], up]); } return out; };
  const hit = { hit: false, point: new V(), normal: new V(), distance: 0 }, from = new V(), dir = new V();
  const clear = (p, q, h) => { from.set(p[0], Math.max(p[1], q[1]) + h, p[2]); dir.set(q[0] - p[0], 0, q[2] - p[2]); const d = dir.length(); dir.divideScalar(d); for (let i = 0; i < chunks.length; i++) { const c = chunks[i], b = boxOf(c); if (c.noFooting || from.y < b.min.y || from.y > b.max.y || Math.min(p[0], q[0]) > b.max.x || Math.max(p[0], q[0]) < b.min.x || Math.min(p[2], q[2]) > b.max.z || Math.max(p[2], q[2]) < b.min.z) continue; ray2.origin.copy(from); ray2.direction.copy(dir); if (c.bvh.raycastFirst(ray2, 2, 0, d)) return false; } return true; };
  const ray2 = new Ray(new V(), new V()); let before = [];
  const low = [], x0 = lo.x + (hi.x - lo.x) * (o.part ?? 0) / (o.of ?? 1), x1 = lo.x + (hi.x - lo.x) * ((o.part ?? 0) + 1) / (o.of ?? 1); let columns = 0, cut = false;
  scan: for (let x = Math.ceil(x0 / G) * G; x < x1; x += G) { const now = []; for (let z = lo.z; z < hi.z; z += G) { columns++; const f = floors(column(x, z)), j = Math.round((z - lo.z) / G), here = f.filter((q) => q[1] >= 0.75).map((q) => [x, q[0], z, q[1]]); for (const q of here) { if (q[3] < 1.65) low.push(q);
      for (const w of [before[j], now[j - 1]]) for (const n of w ?? []) if (Math.abs(n[1] - q[1]) < 0.6 && !clear(q, n, 1.4) && clear(q, n, 0.5) && clear(q, n, 0.75)) low.push([(q[0] + n[0]) / 2, Math.max(q[1], n[1]), (q[2] + n[2]) / 2, 1]); } now[j] = here; if (columns % 4000 === 0) { await sl(); if (performance.now() - t0 > (o.secs ?? 60) * 1000) { cut = +((x - x0) / (x1 - x0)).toFixed(2); break scan; } } } before = now; }
  const scanned = performance.now() - t0;
  // Neighbouring low places are one cluster.
  const at = new Map(), k3 = (i, j) => i * 100003 + j; low.forEach((l, n) => { const k = k3(Math.round(l[0] / G), Math.round((l[2] - lo.z) / G)); (at.get(k) ?? at.set(k, []).get(k)).push(n); });
  const of = new Int32Array(low.length).fill(-1), cl = []; for (let n = 0; n < low.length; n++) { if (of[n] >= 0) continue; const m = [n]; of[n] = cl.length; for (let q = 0; q < m.length; q++) { const l = low[m[q]], i = Math.round(l[0] / G), j = Math.round((l[2] - lo.z) / G); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of at.get(k3(i + a, j + b)) ?? []) if (of[p] < 0 && Math.abs(low[p][1] - l[1]) < 0.6) { of[p] = cl.length; m.push(p); } } cl.push(m); }
  const ways = []; let looked = 0;
  for (const m of cl) {
    if (performance.now() - t0 > (o.secs ?? 60) * 1000 + (o.more ?? 40) * 1000) { cut = cut || 'clusters'; break; }
    let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const n of m) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], low[n][k]); b[k] = Math.max(b[k], low[n][k]); }
    if (b[0] - a[0] > 24 || b[2] - a[2] > 24) { a = a.map((q, k) => k === 1 ? q : q); }
    const w = 2.4, nx = Math.min(120, Math.ceil((b[0] - a[0] + 2 * w) / S)), nz = Math.min(120, Math.ceil((b[2] - a[2] + 2 * w) / S)), cells = [], grid = new Map();
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) for (const [y, air] of floors(column(a[0] - w + i * S, a[2] - w + j * S, b[1] + 6, a[1] - 3))) if (air >= 0.75 && y > a[1] - 1.5 && y < b[1] + 1.5) { const c = { i, j, p: [a[0] - w + i * S, y, a[2] - w + j * S], air, stand: air >= 1.68, id: cells.length, near: [], tall: [], part: -1 }; cells.push(c); const k = i * 1000 + j; (grid.get(k) ?? grid.set(k, []).get(k)).push(c); }
    looked++; if (looked % 20 === 0) await sl();
    for (const c of cells) for (const [di, dj] of [[1, 0], [0, 1]]) for (const q of grid.get((c.i + di) * 1000 + c.j + dj) ?? []) if (Math.abs(q.p[1] - c.p[1]) < 0.4 && clear(c.p, q.p, 0.45) && clear(c.p, q.p, 0.72)) { const up = clear(c.p, q.p, 1.1) && clear(c.p, q.p, 1.5); c.near.push(q); q.near.push(c); if (up) { c.tall.push(q); q.tall.push(c); } }
    // Her body is 0.35 m round: places nearer to a wall are no way for her.
    for (const c of cells) c.tight = [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]].some(([dx, dz]) => !clear(c.p, [c.p[0] + dx * 0.33, c.p[1], c.p[2] + dz * 0.33], 0.55));
    const parts = []; for (const c of cells) { if (!c.stand || c.part >= 0) continue; const g = [c]; c.part = parts.length; for (let q = 0; q < g.length; q++) for (const r of g[q].tall) if (r.stand && r.part < 0) { r.part = c.part; g.push(r); } parts.push(g); }
    const big = new Set(parts.map((g, i) => [g.length, i]).filter(([n]) => n >= 14).map(([, i]) => i)); if (big.size < 2) continue;
    // Through low cells only, from each large standing place to the others.
    const done = new Set(); for (const narrow of [false, true]) for (const s of big) { const seen = new Map(), q = []; for (const c of parts[s]) { if (c.tight && !narrow) continue; seen.set(c, null); q.push(c); } for (let h = 0; h < q.length; h++) for (const r of q[h].near) { if (seen.has(r) || (r.tight && !narrow)) continue; if (r.stand && !big.has(r.part)) { seen.set(r, q[h]); q.push(r); continue; } seen.set(r, q[h]); if (r.stand) { const key = [s, r.part].sort().join(); if (r.part !== s && !done.has(key)) { done.add(key); const way = []; for (let c = r; c; c = seen.get(c)) way.unshift(c); ways.push({ way, narrow, A: parts[s], B: parts[r.part] }); } } else q.push(r); } }
  }
  const mid = (g, c) => { let best = g[0], far = 1e9; for (const x of g) { const d = Math.hypot(x.i - c.i, x.j - c.j); const s = Math.abs(d * S - 1.2) + (x.tight ? 9 : 0); if (s < far) { far = s; best = x; } } return best.p; };
  const out = [], F0 = F.feetPos.clone();
  for (const { way, A, B, narrow } of ways) {
    if (performance.now() - t0 > (o.secs ?? 60) * 1000 + (o.more ?? 40) * 1000 + (o.walk ?? 60) * 1000) { cut = cut || 'walks'; break; }
    const k = Math.max(1, way.findIndex((q, n) => n && (!q.stand || !way[n - 1].tall.includes(q)))), u = way[k - 1].p, v = way[k].p, m = [(u[0] + v[0]) / 2, Math.max(u[1], v[1]), (u[2] + v[2]) / 2];
    let high = Math.min(way[k].air, 1.65); for (let h = 0.45; h < high; h += 0.05) if (!clear(u, v, h)) { high = h; break; }
    let wide = 0; for (const t of [1, -1]) { from.set(m[0], m[1] + 0.5, m[2]); dir.set(-(v[2] - u[2]) * t, 0, (v[0] - u[0]) * t).normalize(); CW.raycast(from, dir, 3, hit); wide += hit.hit ? hit.distance : 3; }
    const pa = mid(A, way[0]), pb = mid(B, way.at(-1)), pts = way.filter((_, n) => n % 3 === 1).map((q) => q.p), go = async (l) => { if (o.walkers === false) return null; const r = await window.__strides(l.map((q) => [q[0], q[1] + 0.05, q[2]]), { secs: 1.6 }); const f = r.find((q) => !q[1]); return f ? `stuck ${f[0]}, ${f[3]}` : 'through: ' + [...new Set(r.map((q) => q[3]))].join(', '); };
    out.push({ at: m.map((q) => +q.toFixed(1)), high: +high.toFixed(2), wide: +wide.toFixed(2), long: +(way.length * S).toFixed(1), narrow, there: await go([pa, ...pts, pb]), back: await go([pb, ...pts.slice().reverse(), pa]), from: pa.map((q) => +q.toFixed(1)), to: pb.map((q) => +q.toFixed(1)) }); await sl();
  }
  F.feetPos.copy(F0); F.velocity.set(0, 0, 0);
  return { columns, low: low.length, clusters: cl.length, looked, found: ways.length, scanned: Math.round(scanned / 1000), all: Math.round((performance.now() - t0) / 1000), cut, ways: out };
};
