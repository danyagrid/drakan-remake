// Heights and sudden moves of one actor through a scene, on a private clock (no pictures):
//   await __sceneHeight('381_1_1', 'Rynn', { fps: 30 }) -> { rows: [[t, hip, lowest joint over the ground, ground, clip], ...] every 0.25 s,
//   hops: [[t, rise or fall of the hip in 0.1 s, clips]] faster than `min` m/s, not at a camera cut }
window.__sceneHeight = async (id, who, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, dt = 1 / (o.fps ?? 30), min = o.min ?? 1.5, V = e._playerPos.constructor;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(100); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(50);
  const tr = c.activeTrack; if (!tr) return 'not played';
  e.setPaused(true); const real = e.render; e.render = () => {};
  const cuts = []; for (let i = 1; i < tr.keyframes.length; i++) if (tr.keyframes[i].time - tr.keyframes[i - 1].time < 0.005) cuts.push(tr.keyframes[i].time);
  const rows = [], hops = [], names = [].concat(who), st = {}; let n = 0;
  try {
    while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.until ?? 1e9) - 0.1) {
      c.update(dt); if (++n % 60 === 0) await sleep(0);
      const t = c.activeElapsed;
      for (const a of c.actors.actors) {
        if (!names.includes(a.data.name) || !a.root?.visible) continue;
        const s = st[a.data.name] ??= { b: [], h: [], next: 0 };
        if (!s.b.length) a.root.traverse((x) => { if (x.isBone) s.b.push(x); });
        a.root.updateWorldMatrix(true, true);
        const p = s.b.map((b) => b.getWorldPosition(new V())), hip = p[0], low = Math.min(...p.map((q) => q.y));
        const clip = [...(a.actions ?? [])].filter(([, x]) => x.isRunning() && x.getEffectiveWeight() > 0.02).map(([k, x]) => k + ':' + x.getEffectiveWeight().toFixed(1)).join('+') || a.body?.getClip().name || '';
        const hit = { hit: false, distance: 0, point: new V(), normal: new V() }; e.collisionWorld.raycast(new V(hip.x, hip.y + 0.2, hip.z), new V(0, -1, 0), 5, hit);
        s.h.push([t, hip.y]); if (s.h.length > 4) s.h.shift();
        const d = hip.y - s.h[0][1], cut = cuts.some((k) => k > s.h[0][0] - dt && k <= t + dt);
        if (!cut && Math.abs(d) > min * (t - s.h[0][0]) && Math.abs(d) > 0.08) hops.push([a.data.name, +t.toFixed(2), +d.toFixed(2), clip]);
        if (t >= s.next) { s.next = t + (o.every ?? 0.25); rows.push([a.data.name, +t.toFixed(2), +hip.y.toFixed(2), hit.hit ? +(low - hit.point.y).toFixed(2) : null, hit.hit ? +hit.point.y.toFixed(2) : null, clip]); }
      }
    }
  } finally { e.render = real; delete e.render; e.setPaused(false); for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(100); } }
  return { rows, hops };
};
