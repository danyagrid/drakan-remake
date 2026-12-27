// For the places lowways.js found her stuck: is that a passage our game blocks? The route finder (reachwalk.js) goes from one side to the other,
// standing with running jumps (1.65 m), then crouched (1.18 m) and rolling (0.75 m) WITHOUT jumps (nobody jumps under a low rock); a low way it finds
// she then tries herself (strides.js). Where nothing leads there, it says how much ground lies behind and which of the level's things stand on it.
//   await __lowJudge(ways, { part: 0, of: 1, secs: 80 }) -> [{ at, high, wide, dir, by: 'standing' | 'crouched' | 'rolling' | 'none', self, ground, things }]
window.__lowJudge = async (ways, o = {}) => {
  const out = [], seen = [], t0 = performance.now(), r = o.round ?? 14, level = window.__engine.worldManager.getLevel?.()?.id ?? o.level;
  let nodes = []; try { nodes = (await (await fetch(`export/levels/${level}/logic.json`)).json()).nodes ?? []; } catch { /* counted as unknown */ }
  const find = async (a, b, q) => { try { const v = await window.__reachWalk({ start: [a[0], a[1] + 0.1, a[2]], targets: { t: b }, step: 0.5, maxNodes: 3500, thin: 0.7, near: 0.6, ...q }); return v.error ? { error: v.error } : v.reached.t; } catch (x) { return { error: String(x).slice(0, 80) }; } };
  let n = -1;
  for (const w of ways) for (const [dir, a, b, told] of [['there', w.from, w.to, w.there], ['back', w.to, w.from, w.back]]) {
    if (told?.startsWith('through') || seen.some((s) => s[0] === dir && Math.hypot(s[1][0] - w.at[0], s[1][1] - w.at[1], s[1][2] - w.at[2]) < 1.2 && Math.hypot(s[2][0] - b[0], s[2][2] - b[2]) < 1.5)) continue; seen.push([dir, w.at, b]);
    n++; if (n % (o.of ?? 1) !== (o.part ?? 0)) continue;
    if (performance.now() - t0 > (o.secs ?? 80) * 1000) { out.push({ cut: n }); break; }
    const box = [[Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - 8, Math.min(a[2], b[2]) - r], [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + 8, Math.max(a[2], b[2]) + r]], row = { at: w.at, high: w.high, wide: w.wide, dir, to: b, by: 'none' };
    for (const [by, height, jumps] of [['standing', 1.65, true], ['crouched', 1.18, false], ['rolling', 0.75, false]]) { const t = await find(a, b, { box, height, jumps }); if (t.error) row.error = t.error; if (!t.reached) continue; row.by = by; if (by !== 'standing') { const go = await window.__strides([a, ...t.route, b].map((p) => [p[0], p[1] + 0.05, p[2]]), { secs: 2.5 }), f = go.find((x) => !x[1]); row.self = f ? `stuck ${f[0]}, ${f[3]}` : 'walked, ' + [...new Set(go.map((x) => x[3]))].join(', '); } break; }
    if (row.by !== 'standing') { // what lies behind
      await find(b, [1e6, 0, 1e6], { box: [[b[0] - 25, b[1] - 10, b[2] - 25], [b[0] + 25, b[1] + 10, b[2] + 25]], maxNodes: 1500, untilReached: false }); const cells = window.__reachWalkCells(); row.ground = Math.round(cells.length * 0.25);
      row.things = nodes.filter((q) => cells.some((c) => Math.hypot(c[0] - q.position[0], c[2] - q.position[2]) < 1 && q.position[1] - c[1] > -1 && q.position[1] - c[1] < 2.5)).slice(0, 6).map((q) => `${q.kind}/${q.class ?? ''}`); }
    out.push(row); await new Promise((z) => setTimeout(z, 0));
  }
  return out;
};
// The short question for every place, a few minutes for the whole game: does a low body (0.75 m, no jumps) get through within `round` metres at all?
// Where it does, she tries that very way herself. 'closed' = no passage for anybody; 'open' + self 'stuck' = to be looked at.
//   await __lowQuick(ways, { secs: 100 }) -> { n, closed, walked, stuck: [...], cut }
window.__lowQuick = async (ways, o = {}) => {
  const t0 = performance.now(), r = o.round ?? 3, res = { n: 0, closed: 0, walked: 0, stuck: [], errors: 0, cut: 0 }, seen = [];
  for (const w of ways) for (const [dir, a, b, told] of [['there', w.from, w.to, w.there], ['back', w.to, w.from, w.back]]) {
    if (told?.startsWith('through') || seen.some((s) => Math.hypot(...s[0].map((q, k) => q - a[k])) < 0.7 && Math.hypot(...s[1].map((q, k) => q - b[k])) < 0.7)) continue; seen.push([a, b]); if (seen.length <= (o.skip ?? 0)) continue; // (go on where an earlier run was cut)
    if (performance.now() - t0 > (o.secs ?? 100) * 1000) { res.cut++; continue; } res.n++;
    const box = [[Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - 3, Math.min(a[2], b[2]) - r], [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + 3, Math.max(a[2], b[2]) + r]];
    let by = null, t = null; for (const height of [1.18, 0.75]) { let v; try { v = await window.__reachWalk({ start: [a[0], a[1] + 0.1, a[2]], targets: { t: b }, step: 0.4, maxNodes: 2500, thin: 0.8, near: 0.6, jumps: false, box, height }); } catch (x) { v = { error: String(x) }; } if (v.error) { res.errors++; break; } if (v.reached.t.reached) { t = v.reached.t; by = height; break; } }
    if (!by) res.closed++; else { const go = await window.__strides([a, ...t.route, b].map((p) => [p[0], p[1] + 0.05, p[2]]), { secs: 2 }), f = go.find((x) => !x[1]); if (f) res.stuck.push({ at: w.at, high: w.high, wide: w.wide, dir, by, a, b, leg: f[0], end: f[3], route: t.route }); else res.walked++; }
    await new Promise((z) => setTimeout(z, 0));
  }
  return res;
};
// Why does she not get along a leg? Per way of moving: how far, steps on too steep ground, her body height, and what a ray towards the goal meets at four heights.
//   __lowWhy(quick.stuck) -> [{ at, leg, rise, steepWay: share of the leg that is too steep to stand on (footing), rows }]
window.__lowWhy = (list, o = {}) => {
  const e = window.__engine, CW = e.collisionWorld, F = e.onFootMode, I = F.input, V = F.feetPos.constructor, own = e.fixedUpdate, out = [], f = new V(), d = new V(), hit = { hit: false, point: new V(), normal: new V(), distance: 0 }; e.combatSystem.invulnerable = true; e.fixedUpdate = () => {};
  try { for (const x of list) {
    const [A, B] = x.leg.split(' -> ').map((q) => q.split(',').map(Number)), L = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1; let steep = 0; const N = 12; for (let i = 0; i <= N; i++) { const p = A.map((q, k) => q + (B[k] - q) * i / N), g = CW.footing(p[0], p[1] + 0.3, p[2], 0.3, 1.2); if (g?.steep) steep++; }
    const rays = [0.2, 0.55, 1.0, 1.5].map((h) => { f.set(A[0], A[1] + h, A[2]); d.set((B[0] - A[0]) / L, 0, (B[2] - A[2]) / L); hit.hit = false; CW.raycast(f, d, L + 0.35, hit); return hit.hit ? `${h}: ${hit.distance.toFixed(2)} n ${hit.normal.toArray().map((q) => q.toFixed(1)).join()}` : `${h}: free`; });
    const rows = [['on foot'], ['waddling', 'KeyC', 'ShiftLeft'], ['rolling', 'KeyC']].map(([name, ...held]) => { F.feetPos.set(A[0], A[1] + 0.1, A[2]); F.prevFeetPos.copy(F.feetPos); F.velocity.set(0, 0, 0); F.tall = 0.72; I.keysDown.clear(); for (const k of held) I.keysDown.add(k); for (let i = 0; i < 40; i++) F.fixedUpdate(1 / 60); const from = F.feetPos.clone(); let near = 99, s = 0, hb = F.heldBack ?? 0; I.keysDown.add('KeyW'); for (let i = 0; i < 300 && near > 0.35; i++) { F.cameraYaw = Math.atan2(-(B[0] - F.feetPos.x), -(B[2] - F.feetPos.z)); F.fixedUpdate(1 / 60); near = Math.min(near, Math.hypot(B[0] - F.feetPos.x, B[2] - F.feetPos.z)); if (CW.footing(F.feetPos.x, F.feetPos.y, F.feetPos.z, 0.3, 0.3)?.steep) s++; } I.keysDown.clear(); return [name, +near.toFixed(2), 'steep', s, 'tall', +F.tall.toFixed(2), 'held back', (F.heldBack ?? 0) - hb, 'began', from.toArray().map((q) => +q.toFixed(2)).join(), 'end', F.feetPos.toArray().map((q) => +q.toFixed(2)).join()].join(' '); });
    out.push({ at: x.at, dir: x.dir, leg: x.leg, rise: +(B[1] - A[1]).toFixed(2), len: +L.toFixed(2), steepWay: +(steep / (N + 1)).toFixed(2), rays, rows });
  } } finally { e.fixedUpdate = own; I.keysDown.clear(); }
  return out;
};
