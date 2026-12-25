// Sudden jumps in scenes: every shown joint of every actor, in world space, at even frame steps. A jump is one frame's
// step far larger than the steps before and after it, with no camera cut in it. Finer than jitter.js (0.5 m) and
// posejumps.js (play only). Also camera jumps that are no keyed cut, and how long real frames take in a scene.
// Load like probe.js on a `&cheats&bgtick` page:
//   await __sceneJumps('<level>', ['<id>', ...], { fps: 60, min: 0.05 })
//   await __sceneFrames('<level>', '<id>', seconds)   the longest real frames while it plays, with the scene's time
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const tick = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  const start = async (level, id) => {
    const e = window.__engine, c = e.cutscenePlayer;
    for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(150); }
    e.scenesSeen.delete(id); void e.playScene(id);
    for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(50);
    return c.isPlaying() && c.actors;
  };
  window.__sceneJumps = async (level, ids, o = {}) => {
    const e = window.__engine, c = e.cutscenePlayer, cam = e.rendererManager.camera, V = e._playerPos.constructor;
    const dt = 1 / (o.fps ?? 60), min = o.min ?? 0.05, all = {};
    for (const id of ids) {
      if (!(await start(level, id))) { all[id] = 'not played'; continue; }
      e.setPaused(true);
      const real = e.render; e.render = () => {};
      const tr = c.activeTrack, cuts = [];
      for (let i = 1; i < tr.keyframes.length; i++) if (tr.keyframes[i].time - tr.keyframes[i - 1].time < 0.005) cuts.push(tr.keyframes[i].time);
      const hist = new Map(), flags = []; let camHist = [], n = 0;
      const cutNear = (t) => cuts.some((k) => k > t - 3.2 * dt && k < t + 1.2 * dt);
      const seen = (p) => { const q = p.clone().project(cam); return q.z < 1 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1; };
      while (c.activeTrack === tr && c.activeElapsed < tr.duration - 0.1) {
        c.update(dt); n += 1;
        if (n % 40 === 0) await tick();
        const t = c.activeElapsed; cam.updateMatrixWorld();
        camHist.push(cam.position.clone()); if (camHist.length > 4) camHist.shift();
        if (camHist.length === 4 && !cutNear(t)) {
          const d = [1, 2, 3].map((i) => camHist[i].distanceTo(camHist[i - 1]));
          if (d[1] > 0.05 && d[1] > 3 * Math.max(d[0], d[2]) + 0.03) flags.push({ who: 'CAMERA', t: +(t - dt).toFixed(2), m: +d[1].toFixed(2) });
        }
        for (const a of c.actors.actors) {
          if (!a.root || !a.root.visible || a.data.class === 'camera') { hist.delete(a); continue; }
          let h = hist.get(a);
          if (!h) { const b = []; a.root.traverse((x) => { if (x.isBone) b.push(x); }); h = { bones: b.length ? b.filter((_, i) => i % 3 === 0) : [a.root], rows: [], last: -9 }; hist.set(a, h); }
          a.root.updateWorldMatrix(true, true);
          h.rows.push({ p: h.bones.map((b) => b.getWorldPosition(new V())), clip: a.body?.getClip().name ?? '' });
          if (h.rows.length > 4) h.rows.shift();
          if (h.rows.length < 4 || cutNear(t)) continue;
          let worst = 0, sum = 0;
          for (let b = 0; b < h.bones.length; b++) {
            const d = [1, 2, 3].map((i) => h.rows[i].p[b].distanceTo(h.rows[i - 1].p[b]));
            if (d[1] > min && d[1] > 2.5 * Math.max(d[0], d[2]) + 0.03) { worst = Math.max(worst, d[1]); sum += 1; }
          }
          if (worst && t - h.last > 0.05 && h.rows[1].p.some(seen)) {
            h.last = t;
            flags.push({ who: a.data.name, t: +(t - dt).toFixed(2), m: +worst.toFixed(2), share: +(sum / h.bones.length).toFixed(2), clip: h.rows[1].clip === h.rows[2].clip ? h.rows[1].clip : h.rows[1].clip + '>' + h.rows[2].clip });
          }
        }
      }
      e.render = real; delete e.render; e.setPaused(false);
      for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(150); }
      all[id] = flags;
      window.__sceneJumpsOut = all;
    }
    window.__sceneJumpsDone = true;
    return all;
  };
  window.__sceneFrames = async (level, id, seconds = 20) => {
    const e = window.__engine, c = e.cutscenePlayer;
    const rows = []; let last = performance.now(); const real = c.update.bind(c);
    c.update = (dt) => { const now = performance.now(); rows.push([+(now - last).toFixed(0), +(c.activeElapsed ?? 0).toFixed(2), +(dt * 1000).toFixed(0)]); last = now; real(dt); };
    await start(level, id); await sleep(seconds * 1000); delete c.update;
    for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(150); }
    const ms = rows.map((r) => r[0]).sort((a, b) => a - b);
    return { frames: rows.length, median: ms[ms.length >> 1], p99: ms[Math.floor(ms.length * 0.99)], worst: rows.slice(1).sort((a, b) => b[0] - a[0]).slice(0, 12) };
  };
})();
