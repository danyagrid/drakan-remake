// Jumping and falling into water, then swimming ashore and walking out (owner, 25 Dec 2026: "jumping into water may cause your death?",
// "going out of water has a weird animation"). Needs moves.js.
// __waterJump(n) -> { falls: { height: [n, dead, hurt] }, deaths: [place...], outs: [{ at, clip, secs, speed, slip, under, pop }] }
window.__waterJump = async (n = 10) => {
  const e = window.__engine, W = e.collisionWorld, V = e._playerPos.constructor, R = __mv(), P = R.P, A = e.animationSystem, cur = P.currentSampler; e.fixedUpdate = () => {}; P.currentSampler = null;
  const ray = (p, d, far) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(p, d, far, h); return h.hit ? h : null; }, down = new V(0, -1, 0), up = new V(0, 1, 0), r2 = (v) => +v.toFixed(2);
  const spots = [], falls = {}, deaths = [], outs = [], t0 = performance.now();
  try {
    for (const v of e.worldManager.activeLevel.waterVolumes) {
      if (v.unseen) continue; const [lo, hi] = v.bounds, x = (lo[0] + hi[0]) / 2, z = (lo[2] + hi[2]) / 2, s = e.worldManager.waterSurfaceAt(x, z, v.surfaceY - 0.3);
      if (!Number.isFinite(s)) continue; const g = ray(new V(x, s - 0.02, z), down, 40), c = ray(new V(x, s + 0.05, z), up, 100); spots.push({ x, z, s, deep: g ? g.distance : 40, clear: c ? c.distance - 2 : 100 });
    }
    const few = (l, k) => Array.from({ length: Math.min(k, l.length) }, (_, i) => l[Math.floor(i * l.length / Math.min(k, l.length))]);
    const kinds = [few(spots.filter((q) => q.deep < 0.6), n), few(spots.filter((q) => q.deep >= 0.6 && q.deep < 1.6), n), few(spots.filter((q) => q.deep >= 1.6), n)];
    const take = P.takeFallDamage ? null : null; let hurts = 0; const own = R.C.damagePlayer; if (own) R.C.damagePlayer = (...a) => { hurts++; };
    try {
      for (let k = 0; k < 3; k++) for (const q of kinds[k]) for (const h of [4, 10, 25, 60]) for (const jump of [false, true]) {
        if (h > q.clear || performance.now() - t0 > 25000) continue; const key = `${['ankle', 'waist', 'deep'][k]} ${h} m${jump ? ' jump' : ''}`, f = (falls[key] ??= [0, 0, 0, 0]);
        P.placeAtSpawn({ position: [q.x, q.s + h, q.z], rotationY: 0 }); P.feetPos.set(q.x, q.s + h, q.z); P.velocity.set(0, -0.1, 0); P.grounded = false; P.jumped = jump; P.topOfFall = q.s + h; hurts = 0; let was = false;
        R.step(Math.min(5.5, 1.5 + Math.sqrt(2 * h / 9.8)), () => { was ||= P.dead; }); f[0]++; if (was) { f[1]++; if (deaths.length < 12) deaths.push([key, r2(q.x), r2(q.s), r2(q.z), r2(q.deep)]); } if (P.fatalFall) f[2]++; if (hurts) f[3]++;
        P.dead = false; P.fatalFall = false;
      }
    } finally { if (own) R.C.damagePlayer = own; }
    const bank = []; for (const q of spots.filter((w) => w.deep > 1.2 && w.deep < 4)) for (let k = 0; k < 8; k++) { const d = new V(-Math.sin(k * Math.PI / 4), 0, -Math.cos(k * Math.PI / 4)), g = ray(new V(q.x + d.x * 9, q.s + 3, q.z + d.z * 9), down, 4); if (g && g.point.y > q.s + 0.1 && g.normal.y > 0.85) { bank.push([q, k * Math.PI / 4]); break; } }
    for (const [q, yaw] of few(bank, n)) {
      if (performance.now() - t0 > 45000) break; P.placeAtSpawn({ position: [q.x, q.s - 1.15, q.z], rotationY: yaw }); P.feetPos.set(q.x, q.s - 1.15, q.z); P.velocity.set(0, 0, 0); P.cameraYaw = P.facingYaw = yaw; P.cameraPitch = 0; R.step(0.1);
      const m = { at: [r2(q.x), r2(q.s), r2(q.z), r2(yaw)], clips: [], secs: 0, slip: 0, under: 0, pop: 0, speed: [] }, feet = []; P.avatarGroup.traverse((j) => { if (/^j_\d+_(lfoot|rfoot|head)$/.test(j.name)) feet.push(j); });
      let out = -1, last = null, mark = P.feetPos.clone(), was = P.isSwimming(), tog = 0; R.down('KeyW'); R.clips.length = 0;
      R.step(9, () => { const sw = P.isSwimming(); if (sw !== was) { tog++; was = sw; if (!sw && out < 0) out = 0; } P.updateCamera(e.rendererManager.camera, 1, 1 / 60); P.avatarGroup.updateMatrixWorld(true); const now = feet.map((j) => new V().setFromMatrixPosition(j.matrixWorld)), v = P.feetPos.distanceTo(mark) * 60; mark.copy(P.feetPos);
        if (out >= 0 && out < 90) { out++; if (last && out > 1) { const jumpH = now.map((p, i) => p.distanceTo(last[i])); m.pop = Math.max(m.pop, ...jumpH); const low = now[0].y < now[1].y ? 0 : 1; const f = feet.map((j, i) => i).filter((i) => !/head/.test(feet[i].name)); const l = f.reduce((a, b) => (now[a].y < now[b].y ? a : b)); m.slip += Math.hypot(now[l].x - last[l].x, now[l].z - last[l].z); m.under = Math.min(m.under, now[l].y - P.feetPos.y); } if (out % 15 === 1) m.speed.push(r2(v)); } last = now; });
      R.up(); m.clips = R.clips.slice(0, 6); m.toggles = tog; for (const k of ['slip', 'under', 'pop']) m[k] = r2(m[k]); m.end = P.isSwimming() ? 'swims' : 'stands'; outs.push(m);
    }
    return { spots: kinds.map((k) => k.length), falls, deaths, outs };
  } finally { P.currentSampler = cur; R.end(); }
};
