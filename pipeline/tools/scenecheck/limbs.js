// Sudden turns of single joints in scenes (an arm that snaps to another place): every joint of every shown actor against
// its own parent, frame by frame. scenejumps.js measures places in the world and misses these when the hand moves little.
// { fast: 250 }: also every stretch where a joint turns faster than that (degrees a second): [from, to, joint, speed, clips].
//   await __limbs(id, { fps: 60, min: 8, who: /julian/i, from, until }) -> { name: [[time, joint, degrees, before, after, clips, 'cut'?]] }
window.__limbs = async (id, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, dt = 1 / (o.fps ?? 60), min = o.min ?? 8, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(60); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(50);
  const tr = c.activeTrack; if (!tr) return 'not played';
  const cam = e.rendererManager.camera, was = cam.position.clone(), look = cam.quaternion.clone(), S = new Map(), cuts = new Set(); let n = 0;
  const clipsOf = (a) => [...a.actions.values(), ...(a.layered?.values?.() ?? [])].filter((x) => x.isScheduled() && x.getEffectiveWeight() > 0.01).map((x) => `${x.getClip().name}@${x.time.toFixed(2)}*${x.getEffectiveWeight().toFixed(2)}`).join(' ');
  e.setPaused(true); e.render = () => {};
  try {
    while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.until ?? 1e9) - 0.05) {
      c.update(dt); if (++n % 60 === 0) await sleep(0);
      if (cam.position.distanceTo(was) > 1 || Math.abs(cam.quaternion.dot(look)) < 0.98) cuts.add(n); was.copy(cam.position); look.copy(cam.quaternion);
      if (c.activeElapsed < (o.from ?? 0)) continue;
      for (const a of c.actors.actors) {
        if (!a.root?.visible || (o.who && !o.who.test(`${a.data.name} ${a.data.class}`))) continue;
        let s = S.get(a); if (!s) { s = { b: [], last: null, d: [], hits: [] }; a.root.traverse((x) => { if (x.isBone) s.b.push(x); }); S.set(a, s); }
        const q = s.b.map((b) => b.quaternion.clone()), info = clipsOf(a);
        if (s.last && s.n === n - 1) { const d = q.map((x, i) => (2 * Math.acos(Math.min(1, Math.abs(x.dot(s.last[i]))))) * 57.3); s.d.push([n, c.activeElapsed, d, s.info, info]); if (s.d.length > 3) s.d.shift();
          if (o.fast) { let w = 0; for (let i = 1; i < d.length; i++) if (d[i] > d[w]) w = i; const v = d[w] / dt, h = s.fast ??= []; if (v > o.fast) { const l = h.at(-1); if (l && c.activeElapsed - l[1] < 0.1) { l[1] = +c.activeElapsed.toFixed(2); if (v > l[3]) { l[2] = s.b[w].name; l[3] = Math.round(v); l[4] = info; } } else h.push([+c.activeElapsed.toFixed(2), +c.activeElapsed.toFixed(2), s.b[w].name, Math.round(v), info]); } }
          if (s.d.length === 3) { const [p, m, x] = s.d; let w = -1; for (let i = 0; i < d.length; i++) if (m[2][i] >= min && m[2][i] > 3 * Math.max(p[2][i], x[2][i], 0.5) && (w < 0 || m[2][i] > m[2][w])) w = i; if (w >= 0) s.hits.push([+m[1].toFixed(2), s.b[w].name, +m[2][w].toFixed(1), m[3], m[4], ...(cuts.has(m[0]) ? ['cut'] : [])]); } } else s.d = [];
        s.last = q; s.n = n; s.info = info;
      }
    }
  } finally { delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(60); } }
  const out = {}; for (const [a, s] of S) if (s.fast?.length) out[`${a.data.name}#${a.data.actorId} fast`] = s.fast; for (const [a, s] of S) if (s.hits.length) out[`${a.data.name}#${a.data.actorId}`] = s.hits; return out;
};
