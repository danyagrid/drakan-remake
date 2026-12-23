// Stutter checker: finds small motion hitches in scenes that the scene checker (probe.js) misses.
// Load like probe.js (copy into the bundle folder as zz_stutter.js, eval the fetched text, remove afterwards).
//   await __stutterCheck('ruined_village', '964_1_2a')        fixed-step detectors (60 fps, plus a 30 fps rerun)
//   await __stutterLive('ruined_village', '964_1_2a', 20)     real-time: frame times and pixel change per frame
// Reads the game only; writes nothing. Thresholds are rough: look at every flag on screen before calling it a bug.
(() => {
  const e = window.__engine;
  const c = e.cutscenePlayer;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const V = e.rendererManager.camera.position.constructor;
  const Q = e.rendererManager.camera.quaternion.constructor;
  const DEG = 180 / Math.PI;

  async function start(level, id) {
    while (c.isPlaying()) { c.skip(); await sleep(250); }
    e.scenesSeen.clear();
    // The game's own loop is paused while a checker drives the scene: otherwise it advances the scene by real frames
    // while we wait for it to start, every run starts at a different scene time and fast movers differ between runs.
    e.setPaused(true);
    e.playSceneChain(`levels/${level}/cutscenes/${id}.json`);
    for (let i = 0; i < 150 && !(c.activeKind === 'camera' && c.activeTrack && c.actors && c.activeTrack.id === id); i++) await sleep(100);
    return c.activeTrack && c.actors && c.activeTrack.id === id ? c.activeTrack : null;
  }

  function bonesOf(root) {
    let bones = null;
    root.traverse((o) => { if (!bones && o.isSkinnedMesh) bones = o.skeleton.bones; });
    return bones || [];
  }

  // One frame of one actor: bone local rotations, foot world positions, root position, running clip times.
  function sample(a) {
    const r = a.root;
    if (!r || !r.visible || a.heldBy) return null;
    r.updateWorldMatrix(true, true);
    const bones = a._sb || (a._sb = bonesOf(r));
    const feet = a._sf || (a._sf = bones.filter((b) => /foot|toe/i.test(b.name)));
    const clips = [];
    for (const [name, act] of a.actions) {
      if (act.isRunning() && act.getEffectiveWeight() > 0.05) clips.push([name, act.time, act.getClip().duration, act.timeScale]);
    }
    return {
      root: r.getWorldPosition(new V()),
      quats: bones.map((b) => b.quaternion.clone()),
      feet: feet.map((b) => b.getWorldPosition(new V())),
      clips,
    };
  }

  async function record(level, id, fps) {
    const track = await start(level, id);
    if (!track) { e.setPaused(false); return null; }
    const logs = new Map();
    const kf = track.keyframes;
    logs.cuts = [0, ...kf.filter((k, i) => i > 0 && (k.time - kf[i - 1].time < 0.005 || k.curve === 'cut')).map((k) => k.time)];
    const names = (a) => a.data.name + (a.data.actorId !== undefined ? `#${a.data.actorId}` : '');
    const steps = Math.ceil(track.duration * fps) - 1;
    for (let i = 0; i < steps && c.activeTrack === track; i++) {
      c.update(1 / fps);
      const t = c.activeElapsed;
      for (const a of c.actors ? c.actors.actors : []) {
        const k = names(a);
        if (!logs.has(k)) logs.set(k, { a, frames: [] });
        logs.get(k).frames.push({ t, s: sample(a) });
      }
    }
    while (c.isPlaying()) { c.skip(); await sleep(250); }
    e.setPaused(false);
    return logs;
  }

  const angle = (q1, q2) => 2 * Math.acos(Math.min(1, Math.abs(q1.dot(q2)))) * DEG;
  const median = (xs) => { const s = [...xs].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

  function detect(logs, fps) {
    const flags = [];
    // A pose may switch at once where the camera cuts (or just after): nobody sees the frame before.
    const atCut = (t) => (logs.cuts || []).some((c) => t > c - 0.034 && t < c + 0.12);
    const add = (actor, kind, t, info) => !(/pop|jerk/.test(kind) && atCut(t)) && flags.push({ actor, kind, t: +t.toFixed(2), info });
    for (const [actor, { frames }] of logs) {
      const f = frames.filter((x) => x.s);
      if (f.length < 8) continue;
      // 1. Pose speed per frame (largest bone turn) and its spikes, and jerk (sudden change of that speed).
      const speed = [];
      for (let i = 1; i < f.length; i++) {
        const a = f[i - 1].s.quats, b = f[i].s.quats;
        let m = 0, which = 0;
        for (let j = 0; j < Math.min(a.length, b.length); j++) { const d = angle(a[j], b[j]); if (d > m) { m = d; which = j; } }
        speed.push({ t: f[i].t, v: m * fps, bone: which, gap: f[i].t - f[i - 1].t > 1.5 / fps });
      }
      for (let i = 3; i < speed.length - 3; i++) {
        const s = speed[i];
        if (s.gap) continue;
        const around = median([speed[i - 3], speed[i - 2], speed[i - 1], speed[i + 1], speed[i + 2], speed[i + 3]].map((x) => x.v));
        if (s.v > 240 && s.v > 4 * Math.max(around, 30)) {
          const clipsNow = f[i + 1].s.clips.map((x) => x[0]).join('+');
          add(actor, 'pop', s.t, `bone ${s.bone} turned ${(s.v / fps).toFixed(1)}° in one frame vs ${(around / fps).toFixed(1)}° around (${clipsNow})`);
        }
        const jerk = Math.abs(speed[i + 1].v - 2 * s.v + speed[i - 1].v);
        if (jerk > 900 && jerk > 6 * Math.max(around, 30)) add(actor, 'jerk', s.t, `pose speed changes by ${jerk.toFixed(0)}°/s in a frame`);
      }
      // 2. Clip time: going backwards away from a loop seam, or standing still while the clip should play.
      for (let i = 1; i < f.length; i++) {
        for (const [name, time, dur, scale] of f[i].s.clips) {
          const prev = f[i - 1].s.clips.find((x) => x[0] === name);
          if (!prev || scale === 0) continue;
          const dt = time - prev[1];
          if (dt < -1e-4 && !(prev[1] > dur - 2.5 / fps && time < 2.5 / fps)) add(actor, 'rewind', f[i].t, `${name} jumped back ${(-dt).toFixed(2)} s`);
          if (Math.abs(dt) < 1e-6 && time > 1e-3 && time < dur - 1e-3) add(actor, 'stall', f[i].t, `${name} stood still at ${time.toFixed(2)} s of ${dur.toFixed(2)}`);
          // 3. Seam pop: the frame a repeating clip starts over compared with ordinary frames.
          if (dt < -1e-4 && prev[1] > dur - 2.5 / fps && i - 1 < speed.length) {
            const s = speed[i - 1];
            const around = median(speed.slice(Math.max(0, i - 8), i - 2).map((x) => x.v));
            if (s && s.v > 3 * Math.max(around, 40)) add(actor, 'seampop', f[i].t, `${name} restarts with a ${(s.v / fps).toFixed(1)}° jump (around ${(around / fps).toFixed(1)}°)`);
          }
        }
      }
      // 4. Stop-go: root speed dips to near zero for a frame or two while moving steadily around it.
      const rs = [];
      for (let i = 1; i < f.length; i++) rs.push({ t: f[i].t, v: Math.hypot(f[i].s.root.x - f[i - 1].s.root.x, f[i].s.root.z - f[i - 1].s.root.z) * fps });
      for (let i = 4; i < rs.length - 4; i++) {
        const around = median([...rs.slice(i - 4, i), ...rs.slice(i + 1, i + 5)].map((x) => x.v));
        if (around > 0.4 && around < 15 && (rs[i].v < 0.3 * around || rs[i].v > 2.5 * around)) {
          add(actor, 'stopgo', rs[i].t, `root ${rs[i].v.toFixed(2)} m/s in a frame vs ${around.toFixed(2)} m/s around`);
        }
      }
      // 5. Foot skate: a foot at its lowest (planted) still sliding along the ground.
      const nf = f[0].s.feet.length;
      for (let k = 0; k < nf; k++) {
        for (let i = 4; i < f.length - 4; i++) {
          const ys = f.slice(i - 4, i + 5).map((x) => (x.s.feet[k] ? x.s.feet[k].y : Infinity));
          const y = ys[4];
          if (!Number.isFinite(y) || y > Math.min(...ys) + 0.02) continue;
          const p0 = f[i - 1].s.feet[k], p1 = f[i].s.feet[k];
          if (!p0 || !p1) continue;
          const v = Math.hypot(p1.x - p0.x, p1.z - p0.z) * fps;
          if (v > 1.2) add(actor, 'skate', f[i].t, `foot ${k} slides ${v.toFixed(2)} m/s while planted`);
        }
      }
    }
    return flags;
  }

  // Compare the same scene at two frame rates: motion that depends on the frame rate (easing per frame, per-frame
  // drift) differs between them at the same scene time.
  function compareRates(a, b) {
    const out = [];
    for (const [actor, la] of a) {
      const lb = b.get(actor);
      if (!lb) continue;
      // Frames next to a "cut" key are skipped: the two runs' frame times differ by a few ms and land either side of it.
      const cuts = (la.a.data.keys || []).filter((k) => k.curve === 'cut').map((k) => k.time);
      for (let i = 1; i < la.frames.length; i += 1) {
        const fa = la.frames[i], prev = la.frames[i - 1];
        if (!fa.s || !prev.s || cuts.some((t) => Math.abs(t - fa.t) < 0.05)) continue;
        const fb = lb.frames.find((x) => Math.abs(x.t - fa.t) < 0.004);
        if (!fb || !fb.s) continue;
        // The allowance grows with the actor's speed: the two runs' frame times differ by up to 4 ms, which is 0.6 m
        // for a fast off-screen move (Heuge P4 at 150 m/s in 1.2a) and nothing for someone walking.
        const speed = fa.s.root.distanceTo(prev.s.root) / Math.max(1e-3, fa.t - prev.t);
        const d = fa.s.root.distanceTo(fb.s.root);
        if (d > 0.05 + speed * 0.005) { out.push({ actor, kind: 'fpsdiff', t: +fa.t.toFixed(2), info: `root ${d.toFixed(2)} m apart at 30 vs 60 fps` }); break; }
      }
    }
    return out;
  }

  function group(flags) {
    const g = {};
    for (const f of flags) (g[`${f.kind}|${f.actor}`] ||= []).push(f);
    return Object.entries(g).map(([k, l]) => `${k} x${l.length} @${l.slice(0, 4).map((x) => x.t).join(',')}: ${l[0].info}`);
  }

  window.__stutterCheck = async (level, id) => {
    const a = await record(level, id, 60);
    if (!a) return ['NOT PLAYED'];
    const b = await record(level, id, 30);
    const flags = [...detect(a, 60), ...(b ? compareRates(b, a) : [])];
    window.__stutterResult = flags;
    return group(flags);
  };

  // Real time: how long each drawn frame took, and how much the picture changed. A frame that changes much less than
  // its neighbours while the camera or people move is a repeated frame (a visible hitch); a long frame is a hitch too.
  window.__stutterLive = async (level, id, seconds = 15) => {
    const track = await start(level, id);
    e.setPaused(false); // live frames: the game's own loop drives this one
    if (!track) return ['NOT PLAYED'];
    const renderer = e.rendererManager.renderer;
    const small = document.createElement('canvas');
    small.width = 96; small.height = 54;
    const g = small.getContext('2d', { willReadFrequently: true });
    let last = null;
    const frames = [];
    const orig = renderer.render.bind(renderer);
    let t0 = performance.now();
    renderer.render = (scene, camera) => {
      orig(scene, camera);
      if (scene !== e.rendererManager.scene) return;
      g.drawImage(renderer.domElement, 0, 0, small.width, small.height); // same task as the draw: the buffer is intact
      const px = g.getImageData(0, 0, small.width, small.height).data;
      let diff = 0;
      if (last) for (let i = 0; i < px.length; i += 4) diff += Math.abs(px[i] - last[i]) + Math.abs(px[i + 1] - last[i + 1]) + Math.abs(px[i + 2] - last[i + 2]);
      last = px.slice();
      const now = performance.now();
      frames.push({ t: c.activeElapsed, ms: now - t0, diff: diff / (small.width * small.height) });
      t0 = now;
    };
    try {
      const end = performance.now() + seconds * 1000;
      while (performance.now() < end && c.activeTrack === track) await sleep(100);
    } finally {
      renderer.render = orig;
    }
    const flags = [];
    const msMed = median(frames.map((f) => f.ms));
    for (let i = 3; i < frames.length - 3; i++) {
      const f = frames[i];
      if (f.ms > Math.max(50, 3 * msMed)) flags.push({ actor: 'frame', kind: 'longframe', t: +f.t.toFixed(2), info: `${f.ms.toFixed(0)} ms (median ${msMed.toFixed(0)})` });
      const around = median([frames[i - 2], frames[i - 1], frames[i + 1], frames[i + 2]].map((x) => x.diff));
      if (around > 1.5 && f.diff < 0.2 * around) flags.push({ actor: 'frame', kind: 'repeat', t: +f.t.toFixed(2), info: `picture barely changed (${f.diff.toFixed(2)} vs ${around.toFixed(2)})` });
      if (around > 0.5 && f.diff > 5 * around && f.diff > 8) flags.push({ actor: 'frame', kind: 'jump', t: +f.t.toFixed(2), info: `picture changed ${f.diff.toFixed(1)} vs ${around.toFixed(1)} (cut or pop)` });
    }
    while (c.isPlaying()) { c.skip(); await sleep(250); }
    e.setPaused(false);
    window.__stutterLiveFrames = frames;
    return { frames: frames.length, medianMs: +msMed.toFixed(1), flags: group(flags) };
  };
})();
