// Do the figures of a scene slide? Whoever walks has one foot that stands still. For every figure and picture: the joints near the ground, and how fast the
// slowest of them goes over it. Everything of the body near the ground moving on together for 0.25 s or more is sliding.
//   await __footSlide(['381_1_1'], { rate: 30, speed: 0.35 }) -> { id: [[from, to, name, clip, m slid, m/s, in view?, falls?]] }
window.__footSlide = async (ids, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), rate = o.rate ?? 30, fast = o.speed ?? 0.35, all = {}, hit = { hit: false, distance: 0, point: new V(), normal: new V() }, cam = e.rendererManager.camera;
  for (const id of ids) {
    for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(60); }
    e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
    const tr = c.activeTrack; if (!tr) { all[id] = 'not played'; continue; }
    e.setPaused(true); const draw = e.render; e.render = () => {}; const st = new Map(), rows = []; let n = 0;
    const end = (a, s) => { if (s.on && s.on.last - s.on.from >= 0.25 && s.on.far > 0.15) rows.push([+s.on.from.toFixed(2), +s.on.last.toFixed(2), a.data.name, s.on.clip, +s.on.far.toFixed(2), +(s.on.far / (s.on.last - s.on.from)).toFixed(2), s.on.seen, /death|fall|1_4down|knock|hit/i.test(s.on.clip) ? 'falls' : '']); s.on = null; };
    try {
      while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.to ?? 1e9) - 0.05) {
        c.update(1 / rate); if (++n % 30 === 0) await sleep(0); if (c.activeTrack !== tr || !c.actors) break; const t = c.activeElapsed; cam.updateMatrixWorld();
        for (const a of c.actors.actors) {
          if (!a.root || !a.body || !a.standFoot || a.heldBy) continue; let s = st.get(a); if (!s) { s = { bones: [], was: null, on: null }; a.root.traverse((b) => { if (b.isBone && !/tail|wing|hair|weapon|cape|cloth/i.test(b.name)) s.bones.push(b); }); st.set(a, s); }
          if (!a.root.visible) { s.was = null; end(a, s); continue; }
          a.root.updateMatrixWorld(true); const p = s.bones.map((b) => b.getWorldPosition(new V())), low = Math.min(...p.map((q) => q.y)); let least = Infinity;
          if (s.was) for (let i = 0; i < p.length; i++) if (p[i].y < low + 0.22 || s.was[i].y < s.low + 0.22) least = Math.min(least, Math.hypot(p[i].x - s.was[i].x, p[i].z - s.was[i].z) * rate);
          const jump = least * (1 / rate) > 0.5; s.was = p; s.low = low;
          if (least < Infinity && !jump && least > fast) {
            if (!s.on) { e.collisionWorld.raycast(new V(p[0].x, low + 0.5, p[0].z), new V(0, -1, 0), 2, hit); if (!hit.hit || hit.distance > 1.0) continue; const q = p[0].clone().project(cam); s.on = { from: t, last: t, far: 0, clip: a.body.getClip().name, seen: q.z < 1 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.2 ? 'seen' : '' }; }
            s.on.last = t; s.on.far += least / rate;
          } else end(a, s);
        }
      }
      for (const [a, s] of st) end(a, s);
    } finally { e.render = draw; delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(60); } }
    all[id] = rows.sort((x, y) => x[0] - y[0]);
  }
  return all;
};
