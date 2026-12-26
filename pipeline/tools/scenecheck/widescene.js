// A scene as a wide screen with a fast picture rate shows it: people who appear or vanish in the picture without a cut, who jump aside, whose feet
// slide while they walk, whose head turns away from the body. The original was made for 4:3: what is at |x| > edge43 it never showed.
//   await __wideScene(['381_1_1'], { rate: 165, aspect: 21 / 9 }) -> { id: [[s, name, 'appears' | 'vanishes' | 'jumps' | 'slides' | 'head', amount, clip, x in 4:3 widths]] }
window.__wideScene = async (ids, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), rate = o.rate ?? 165, all = {}, wide = (o.aspect ?? 21 / 9) / (4 / 3), cam = e.rendererManager.camera;
  for (const id of ids) {
    for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
    e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
    const tr = c.activeTrack; if (!tr) { all[id] = 'not played'; continue; }
    e.setPaused(true); e.render = () => {}; const st = new Map(), rows = []; let n = 0, camWas = null, camStep = 0, cut = -1, qWas = null;
    const f = 1 / Math.tan((cam.fov * Math.PI) / 360); // half heights
    const place = (p) => { const q = p.clone().applyMatrix4(cam.matrixWorldInverse); const k = 1 / Math.tan((cam.fov * Math.PI) / 360); return q.z > -0.2 ? null : { x: (q.x * k) / -q.z / (4 / 3), y: (q.y * k) / -q.z, far: -q.z }; };
    const seen = (q, m = 1) => q && Math.abs(q.x) < wide * m && Math.abs(q.y) < 1.15 && q.far < 60;
    // A foot slides only while it is on the ground: joints within 4 cm of their least height in this clip (a run has both feet in the air at times).
    const shut = (s) => { const r = s.run; s.run = null; if (!r || r.at.length < 12) return; const N = r.at[0].p.length, low = [...Array(N).keys()].map((n) => Math.min(...r.at.map((x) => x.p[n].y - x.y))), min = Math.min(...low); let far = 0, sec = 0, from = 0, xs = 0;
      for (let i = 1; i < r.at.length; i++) { const A = r.at[i - 1], B = r.at[i]; if (!B.seen) continue; let v = Infinity; for (let n = 0; n < N; n++) if (low[n] < min + 0.12 && A.p[n].y - A.y < low[n] + 0.04 && B.p[n].y - B.y < low[n] + 0.04) v = Math.min(v, Math.hypot(B.p[n].x - A.p[n].x, B.p[n].z - A.p[n].z)); if (v < Infinity) { far += v; sec += B.t - A.t; from ||= B.t; xs = B.x; } }
      if (sec > 0.1 && far / sec > (o.slide ?? 0.45) && far > 0.12) rows.push([+from.toFixed(2), s.name, 'slides', far.toFixed(2) + ' m in ' + sec.toFixed(2) + ' s on the ground, ' + (far / sec).toFixed(2) + ' m/s', r.clip, xs]); };
    try {
      while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.to ?? 1e9) - 0.02) {
        c.update(1 / rate); if (++n % 150 === 0) await sleep(0); if (c.activeTrack !== tr || !c.actors) break; const t = c.activeElapsed; cam.updateMatrixWorld();
        const cp = cam.position.clone(), turned = qWas ? cam.quaternion.angleTo(qWas) : 0; if (camWas && (cp.distanceTo(camWas) > camStep * 3 + 0.1 || turned > 0.12)) cut = t; camStep = camWas ? cp.distanceTo(camWas) : 0; camWas = cp; qWas = cam.quaternion.clone();
        for (const a of c.actors.actors) {
          if (!a.root || a.heldBy || !a.standFoot) continue; let s = st.get(a);
          if (!s) { s = { name: a.data.name, low: [], hip: null, was: null, vis: t < 0.1 ? null : false }; a.root.traverse((b) => { if (!b.isBone) return; s.hip ??= b; if (/head/i.test(b.name) && !/hair/i.test(b.name)) s.head ??= b; if (/foot|toe|ankle|heel|hoof|paw|claw/i.test(b.name)) s.low.push(b); }); st.set(a, s); if (!s.low.length) rows.push([+t.toFixed(2), s.name, 'NO FEET FOUND: not checked for sliding', 0, '', 0]); }
          const vis = a.root.visible, clip = a.body?.getClip().name ?? ''; a.root.updateWorldMatrix(true, true); const hip = s.hip.getWorldPosition(new V()), q = place(hip);
          if (s.vis !== null && vis !== s.vis && t - cut > 0.03 && seen(vis ? q : s.q, 0.98) && !a.fade) rows.push([+t.toFixed(2), s.name, vis ? 'appears' : 'vanishes', +(cut < 0 ? t : t - cut).toFixed(2) + ' s after the cut', clip, +(vis ? q : s.q).x.toFixed(2)]);
          s.vis = vis; s.q = q; if (!vis) { s.was = s.v = null; shut(s); continue; }
          const v = s.was && hip.clone().sub(s.was.hip);
          if (v && s.v && t - cut > 0.03 && seen(q)) { const d = v.clone().sub(s.v).length(); if (d > (o.jump ?? 0.05) && t - (s.said ?? -1) > 0.1) { rows.push([+t.toFixed(2), s.name, 'jumps', +d.toFixed(3), clip, +q.x.toFixed(2)]); s.said = t; } }
          const p = s.low.map((b) => b.getWorldPosition(new V()));
          if (s.run && (s.run.clip !== clip || s.run.key !== a.keyIndex || t - cut < 0.02)) shut(s);
          if (p.length && clip) { s.run ??= { clip, key: a.keyIndex, at: [] }; s.run.at.push({ t, p, y: a.root.position.y, seen: seen(q), x: q ? +q.x.toFixed(2) : 0 }); }
          // Head against the chest: more than a neck can turn.
          if (!seen(q)) { s.headWas = undefined; s.turn = undefined; }
          if (s.head && seen(q)) { const up = new V(0, 1, 0).applyQuaternion(s.head.getWorldQuaternion(cam.quaternion.clone())); const w = s.headWas; if (w && t - cut > 0.03) { const turn = up.angleTo(w); if (s.turn !== undefined && turn - s.turn > 0.12 && t - (s.saidHead ?? -1) > 0.1) { rows.push([+t.toFixed(2), s.name, 'head', +turn.toFixed(2) + ' rad in one picture', clip, +q.x.toFixed(2)]); s.saidHead = t; } s.turn = turn; } s.headWas = up; }
          s.was = { hip, p }; s.v = v;
        }
      }
      for (const s of st.values()) shut(s);
    } finally { delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(50); } }
    all[id] = rows.sort((a, b) => a[0] - b[0]);
  }
  return all;
};

// How fast the feet of a walker's clip go over the ground, against how fast his keys (or his clip's own travel) move him.
//   await __strides(['381_1_1']) -> { id: [[from, to, name, clip, m/s he goes, m/s his feet make, clip speed, seen on a wide picture at x]] }
window.__strides = async (ids, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), rate = o.rate ?? 60, all = {};
  for (const id of ids) {
    for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
    e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
    const tr = c.activeTrack; if (!tr) { all[id] = 'not played'; continue; } e.setPaused(true); e.render = () => {}; const st = new Map(), rows = []; let n = 0;
    const shut = (s) => { const g = s.g; s.g = null; if (g && g.last - g.from > 0.4 && g.n > 4) { const m = (l) => l.sort((a, b) => a - b)[l.length >> 1]; rows.push([+g.from.toFixed(2), +g.last.toFixed(2), s.name, g.clip, +(g.far / (g.last - g.from)).toFixed(2), +m(g.feet).toFixed(2), g.speed, g.xs.length ? [+(g.xs.length / rate).toFixed(2) + ' s', +Math.min(...g.xs).toFixed(2), +Math.max(...g.xs).toFixed(2)].join(' ') : 'not seen']); } };
    try { while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.to ?? 1e9) - 0.02) {
      c.update(1 / rate); if (++n % 100 === 0) await sleep(0); if (c.activeTrack !== tr || !c.actors) break; const t = c.activeElapsed;
      for (const a of c.actors.actors) { if (!a.root || !a.body || a.heldBy || !a.standFoot) continue; let s = st.get(a); if (!s) { s = { name: a.data.name, low: [], g: null }; a.root.traverse((b) => { if (b.isBone && /foot|toe|ankle|heel|hoof|paw|claw/i.test(b.name)) s.low.push(b); }); st.set(a, s); }
        const clip = a.body.getClip().name; if (!a.root.visible || !/walk|run|step|strafe/i.test(clip) || (s.g && (s.g.clip !== clip || s.key !== a.keyIndex))) { shut(s); s.was = null; if (!a.root.visible || !/walk|run|step|strafe/i.test(clip)) continue; }
        s.key = a.keyIndex; a.root.updateWorldMatrix(true, true); const r = a.root.position.clone(), p = s.low.map((b) => b.getWorldPosition(new V()).sub(r)); s.g ??= { from: t, last: t, far: 0, n: 0, feet: [], xs: [], clip, speed: +a.body.getEffectiveTimeScale().toFixed(2) };
        if (s.was && p.length && s.was.length === p.length) { const low = Math.min(...p.map((q) => q.y)); let i = p.findIndex((q) => q.y === low); s.g.far += Math.hypot(r.x - s.r.x, r.z - s.r.z); s.g.feet.push(Math.hypot(p[i].x - s.was[i].x, p[i].z - s.was[i].z) * rate); s.g.n++; s.g.last = t; { const cam = e.rendererManager.camera; cam.updateMatrixWorld(); const q = r.clone().applyMatrix4(cam.matrixWorldInverse), k = 1 / Math.tan((cam.fov * Math.PI) / 360) / (4 / 3), x = (q.x * k) / -q.z; if (q.z < -0.2 && q.z > -60 && Math.abs(x) < 1.8) s.g.xs.push(x); } }
        s.was = p; s.r = r; } }
      for (const s of st.values()) shut(s);
    } finally { delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(50); } }
    all[id] = rows.sort((a, b) => a[0] - b[0]);
  } return all;
};
