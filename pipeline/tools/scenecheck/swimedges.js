// Swimming against walls and over edges under water (owner, 25 Dec 2026: "swimming against a wall is broken", "swimming over edges is broken"). Needs moves.js.
//   await __swimEdges({ walls: 12, edges: 12 }) -> { walls: [...], edges: [...], bad: [[kind, place, what, value]] }
// Walls: she swims into one for 3 s, looking level, up and down. Edges: from deeper water over a ledge that lies under her body but over her feet.
window.__swimEdges = async (o = {}) => {
  const e = window.__engine, W = e.collisionWorld, V = e._playerPos.constructor, R = __mv(), P = R.P, bad = [], walls = [], edges = [], cam = e.rendererManager?.camera ?? e.camera, A = e.animationSystem, t0 = performance.now(), cur = P.currentSampler; e.fixedUpdate = () => {}; P.currentSampler = null;
  const hit = (p, d, far) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(p, d, far, h); return h.hit ? h : null; }, down = new V(0, -1, 0), r2 = (v) => +v.toFixed(2);
  try {
    const wallAt = [], edgeAt = [];
    for (const v of e.worldManager.activeLevel?.waterVolumes ?? []) {
      const lo = v.bounds.min ?? new V(...v.bounds[0]), hi = v.bounds.max ?? new V(...v.bounds[1]), s = v.surfaceY, st = Math.max(2, Math.min(9, Math.max(hi.x - lo.x, hi.z - lo.z) / 40));
      for (let x = lo.x + 1; x < hi.x; x += st) for (let z = lo.z + 1; z < hi.z; z += st) {
        if (performance.now() - t0 > 12000) break; const top0 = e.worldManager.waterSurfaceAt(x, z, s - 0.5); if (Math.abs(top0 - s) > 0.05) continue; /* the box of a water is wider than the water */ const g = hit(new V(x, s - 0.05, z), down, 40); if (!g || g.distance < 2.6) continue; const up = hit(new V(x, s - 1.2, z), new V(0, 1, 0), 1.6); if (up) continue;
        for (let k = 0; k < 8; k++) { const d = new V(-Math.sin(k * Math.PI / 4), 0, -Math.cos(k * Math.PI / 4)); if (hit(new V(x, s - 1.2, z), d, 1.2)) continue;
          const mid = hit(new V(x, s - 1.0, z), d, 5), low = hit(new V(x, s - 2.0, z), d, 5), top = hit(new V(x, s + 0.6, z), d, 5);
          if (mid && low && Math.abs(mid.normal.y) < 0.35) wallAt.push([x, s, z, k * Math.PI / 4, g.distance]);
          else if (!mid && Math.abs(e.worldManager.waterSurfaceAt(x + d.x * 5, z + d.z * 5, s - 0.3) - s) < 0.05) { const f = hit(new V(x + d.x * 5, s - 0.05, z + d.z * 5), down, 40); if (f && f.normal.y > 0.8 && f.distance < g.distance - 0.7) edgeAt.push([x, s, z, k * Math.PI / 4, g.distance, f.distance]); }
        }
      }
    }
    const pick = (l, n) => Array.from({ length: Math.min(n, l.length) }, (_, i) => l[Math.floor(i * l.length / Math.min(n, l.length))]);
    const swim = (x, y, z, yaw, look, secs) => {
      R.put(new V(x, y, z), yaw); P.feetPos.set(x, y, z); P.velocity.set(0, 0, 0); R.step(0.05); P.cameraYaw = P.facingYaw = yaw; P.cameraPitch = -look; const a = P.feetPos.clone(), m = { toggles: 0, clips: 0, pitch: 0, jump: 0, inWall: 0, bob: 0 };
      let sw = P.isSwimming(), pp = null, clip = null, last = P.feetPos.clone(), vy = 0; R.down('KeyW');
      R.step(secs, () => { if (P.isSwimming() !== sw) { sw = !sw; m.toggles++; } const c = A.actors.get('player').activeMixerAction?.getClip().name; if (clip && c !== clip) m.clips++; clip = c; if (pp !== null) m.pitch = Math.max(m.pitch, Math.abs(P.swimPitch - pp)); pp = P.swimPitch;
        const dy = P.feetPos.y - last.y; if (dy * vy < 0 && Math.abs(dy) > 0.004) m.bob++; if (Math.abs(dy) > 0.002) vy = dy; m.jump = Math.max(m.jump, P.feetPos.distanceTo(last)); last.copy(P.feetPos);
        P.updateCamera(cam, 1, 1 / 60); P.avatarGroup.updateMatrixWorld(true); const c0 = P.feetPos.clone(); c0.y += 0.9; P.avatarGroup.traverse((j) => { if (!/^j_\d+_(head|rhand|lhand|lfoot|rfoot)$/.test(j.name)) return; const q = j.getWorldPosition(new V()), d = q.clone().sub(c0), n = d.length(); d.divideScalar(n); const h = hit(c0, d, n); if (h) m.inWall = Math.max(m.inWall, n - h.distance); }); });
      R.up(); const d = P.feetPos.clone().sub(a); m.ahead = r2(-d.x * Math.sin(yaw) - d.z * Math.cos(yaw)); m.up = r2(d.y); m.end = P.isSwimming() ? 'swims' : P.grounded ? 'stands' : 'air'; for (const k of ['pitch', 'jump', 'inWall']) m[k] = r2(m[k]); return m;
    };
    const judge = (kind, at, m) => { if (m.toggles > 1) bad.push([kind, at, 'in and out of the water', m.toggles]); if (m.clips > 3) bad.push([kind, at, 'pose flips', m.clips]); if (m.pitch > 0.12) bad.push([kind, at, 'tilts in one step', m.pitch]); if (m.jump > 0.2) bad.push([kind, at, 'jumps', m.jump]); if (m.inWall > 0.3) bad.push([kind, at, 'body in the wall', m.inWall]); if (m.bob > 8) bad.push([kind, at, 'trembles', m.bob]); };
    for (const w of pick(wallAt, o.walls ?? 12)) { for (const look of [0, 0.7, -0.7]) { const m = swim(w[0], w[1] - Math.min(1.6, w[4] - 0.6), w[2], w[3], look, 3), at = [...w.slice(0, 4).map(r2), look]; walls.push([at, m]); judge('wall', at, m); } await new Promise((r) => setTimeout(r, 0)); }
    for (const w of pick(edgeAt, o.edges ?? 12)) { const y = Math.max(w[1] - w[4] + 0.1, w[1] - w[5] - 0.45), m = swim(w[0], Math.min(y, w[1] - 1.02), w[2], w[3], 0, 5), at = [...w.map(r2), r2(y)]; edges.push([at, m]); judge('edge', at, m); if (m.ahead < 4 && m.end === 'swims') bad.push(['edge', at, 'held by the edge', m.ahead]); await new Promise((r) => setTimeout(r, 0)); }
    return { found: [wallAt.length, edgeAt.length], walls, edges, bad };
  } finally { P.currentSampler = cur; R.end(); }
};
