// Every clip change of every visible figure in a scene: how fast joints turn there against the seconds around it, and how far the body sinks into or
// lifts off the ground. await __transitions('964_1_2a') -> rows sorted by how bad: [who, t, from>to, blend, peak rad/s, usual rad/s, lowest, highest clearance, on screen]
window.__transitions = async (id, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, dt = 1 / 30, V = e._playerPos.constructor, Q = e.onFootMode.group?.quaternion?.constructor;
  const cam = e.rendererManager.camera, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(100); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(50);
  const tr = c.activeTrack; if (!tr) return 'not played';
  e.setPaused(true); const real = e.render; e.render = () => {}; const st = new Map(), cuts = []; let n = 0;
  for (let i = 1; i < tr.keyframes.length; i++) if (tr.keyframes[i].time - tr.keyframes[i - 1].time < 0.005) cuts.push(tr.keyframes[i].time);
  try {
    while (c.activeTrack === tr && c.activeElapsed < tr.duration - 0.1) {
      c.update(dt); if (++n % 40 === 0) await sleep(0); const t = c.activeElapsed; cam.updateMatrixWorld();
      for (const a of c.actors.actors) {
        if (!a.root?.visible || a.data.class === 'camera' || !a.data.clips?.length) { const s = st.get(a); if (s) s.last = null; continue; }
        let s = st.get(a); if (!s) { s = { b: [], last: null, f: [] }; a.root.traverse((x) => { if (x.isBone) s.b.push(x); }); st.set(a, s); }
        if (!s.b.length) continue; a.root.updateWorldMatrix(true, true);
        const p = s.b.filter((_, i) => i % 2 === 0).map((b) => b.getWorldPosition(new V())), hip = p[0];
        const hit = { hit: false, distance: 0, point: new V(), normal: new V() }; e.collisionWorld.raycast(new V(hip.x, hip.y + 0.3, hip.z), new V(0, -1, 0), 6, hit);
        const q = s.b.map((b) => b.quaternion.clone()); let w = 0; if (s.last) q.forEach((x, i) => { w = Math.max(w, x.angleTo(s.last[i]) / dt); });
        if (cuts.some((k) => k > t - 1.5 * dt && k <= t + 0.5 * dt)) w = 0; s.last = q;
        const v = hip.clone().project(cam);
        s.f.push([t, w, hit.hit ? Math.min(...p.map((x) => x.y)) - hit.point.y : null, v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1.2]);
      }
    }
  } finally { e.render = real; delete e.render; e.setPaused(false); }
  const rows = [];
  for (const [a, s] of st) {
    const clips = a.data.clips.filter((x) => (x.channel ?? 0) === 0).sort((x, y) => x.time - y.time);
    clips.forEach((k, i) => {
      const f = s.f.filter((x) => x[0] >= k.time - 0.05 && x[0] <= k.time + Math.max(0.3, k.blend ?? 0) + 0.1); if (!f.length) return;
      const near = s.f.filter((x) => x[0] >= k.time - 1.2 && x[0] <= k.time + 2.5 && !f.includes(x)).map((x) => x[1]).sort((x, y) => x - y);
      const peak = Math.max(...f.map((x) => x[1])), usual = near[Math.floor(near.length * 0.95)] ?? 0, y = f.map((x) => x[2]).filter((x) => x !== null);
      rows.push([a.data.name, +k.time.toFixed(2), (clips[i - 1]?.clip ?? 'rest') + '>' + k.clip, k.blend, +peak.toFixed(1), +usual.toFixed(1), y.length ? +Math.min(...y).toFixed(2) : null, y.length ? +Math.max(...y).toFixed(2) : null, f.some((x) => x[3]) ? 'seen' : '']);
    });
  }
  for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(100); }
  const bad = (r) => Math.max(0, r[4] - 1.3 * r[5]) / 4 + Math.max(0, -0.1 - (r[6] ?? 0)) * 10 + Math.max(0, (r[7] ?? 0) - 0.25) * 4;
  return rows.filter((r) => r[8] || o.all).sort((x, y) => bad(y) - bad(x));
};
